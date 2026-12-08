import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  BOOK_COMPLETED_ROUTING_KEY,
  COVER_ISSUE_REPORTED_EVENT_VERSION,
  COVER_ISSUE_REPORTED_ROUTING_KEY,
  COVER_ISSUE_TYPES,
  PermanentEventError,
  READING_STARTED_ROUTING_KEY,
  REVIEW_PUBLISHED_ROUTING_KEY,
  TransientEventError,
  USER_FOLLOWED_ROUTING_KEY,
  USER_UNFOLLOWED_ROUTING_KEY,
  type CoverIssueType,
  type LibrisDomainEventPayload,
  type NotificationConsumerRoutingKey,
} from '../events/notification-events.js';
import { FollowProjectionService } from '../follows/follow-projection.service.js';
import {
  Prisma,
  type NotificationResourceType,
  type NotificationType,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AdminDirectoryClient } from '../s2s/admin-directory.client.js';
import {
  ServiceAuthConfigurationError,
  ServiceAuthTransientError,
} from '../s2s/service-auth.errors.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class NotificationDeliveryService {
  private readonly logger = new Logger(NotificationDeliveryService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FollowProjectionService)
    private readonly follows: FollowProjectionService,
    @Inject(AdminDirectoryClient)
    private readonly adminDirectory: AdminDirectoryClient,
  ) {}

  async handleDomainEvent(
    routingKey: NotificationConsumerRoutingKey,
    payload: LibrisDomainEventPayload,
    eventId: string,
  ): Promise<void> {
    if (routingKey === COVER_ISSUE_REPORTED_ROUTING_KEY) {
      await this.handleCoverIssueReported(payload, eventId);
      return;
    }

    if (
      routingKey === USER_FOLLOWED_ROUTING_KEY ||
      routingKey === USER_UNFOLLOWED_ROUTING_KEY
    ) {
      await this.handleFollowLifecycle(routingKey, payload, eventId);
      return;
    }

    if (routingKey === REVIEW_PUBLISHED_ROUTING_KEY) {
      if (payload.hasWrittenReview !== true) {
        this.logger.debug(
          `Skipping rating-only ReviewPublished event ${eventId}`,
        );
        return;
      }
    }

    const actorId = payload.userId;
    if (typeof actorId !== 'string') {
      throw new PermanentEventError('missing actor userId');
    }

    const draft = buildActivityNotification(routingKey, payload);
    if (draft === null) {
      throw new PermanentEventError(
        `unsupported activity routing key ${routingKey}`,
      );
    }

    const followerIds = await this.follows.listFollowerIds(actorId);
    const recipients = followerIds.filter((id) => id !== actorId);

    for (const recipientId of recipients) {
      await this.insertIdempotent({
        recipientId,
        type: draft.type,
        actorId,
        resourceType: draft.resourceType,
        resourceId: draft.resourceId,
        title: draft.title,
        message: draft.message,
        eventId,
        deliveryKey: `${eventId}:${recipientId}`,
        createdAt: parseOccurredAt(payload.occurredAt),
      });
    }
  }

  private async handleCoverIssueReported(
    payload: LibrisDomainEventPayload,
    eventId: string,
  ): Promise<void> {
    const report = parseCoverIssueReportedPayload(payload, eventId);
    const admins = await this.listAdministratorsForFanout();

    if (admins.length === 0) {
      this.logger.warn(
        `CoverIssueReported ${eventId}: admin directory empty; no notifications created`,
      );
      return;
    }

    const { title, message } = buildCoverIssueNotificationCopy(report);
    const createdAt = parseOccurredAt(report.occurredAt);

    for (const admin of admins) {
      await this.insertIdempotent({
        recipientId: admin.id,
        type: 'COVER_ISSUE_REPORTED',
        actorId: report.userId,
        resourceType: 'COVER_REPORT',
        resourceId: report.reportId,
        title,
        message,
        eventId,
        deliveryKey: `${eventId}:${admin.id}`,
        createdAt,
      });
    }
  }

  private async listAdministratorsForFanout(): Promise<
    ReadonlyArray<{ id: string }>
  > {
    try {
      return await this.adminDirectory.listAdmins();
    } catch (error) {
      if (error instanceof ServiceAuthTransientError) {
        throw new TransientEventError(
          'Auth Service admin directory temporarily unavailable',
        );
      }
      if (error instanceof ServiceAuthConfigurationError) {
        throw new PermanentEventError(
          'Service authentication configuration or authorization failed',
        );
      }
      throw error;
    }
  }

  private async handleFollowLifecycle(
    routingKey:
      | typeof USER_FOLLOWED_ROUTING_KEY
      | typeof USER_UNFOLLOWED_ROUTING_KEY,
    payload: LibrisDomainEventPayload,
    eventId: string,
  ): Promise<void> {
    await this.follows.applyFollowEvent(routingKey, payload, eventId);

    if (routingKey !== USER_FOLLOWED_ROUTING_KEY) {
      return;
    }

    const followerId = payload.followerId ?? payload.userId;
    const followingId = payload.followingId;
    if (typeof followerId !== 'string' || typeof followingId !== 'string') {
      throw new PermanentEventError('invalid follow notification identities');
    }
    if (followerId === followingId) {
      return;
    }

    // Always attempt insert; deliveryKey makes redelivery safe even if the
    // projection step already recorded the event on a prior partial success.
    await this.insertIdempotent({
      recipientId: followingId,
      type: 'USER_FOLLOWED',
      actorId: followerId,
      resourceType: 'USER',
      resourceId: followerId,
      title: 'New follower',
      message: 'Someone started following you',
      eventId,
      deliveryKey: `${eventId}:${followingId}`,
      createdAt: parseOccurredAt(payload.occurredAt),
    });
  }

  private async insertIdempotent(input: {
    recipientId: string;
    type: NotificationType;
    actorId: string | null;
    resourceType: NotificationResourceType | null;
    resourceId: string | null;
    title: string;
    message: string;
    eventId: string;
    deliveryKey: string;
    createdAt: Date;
  }): Promise<void> {
    try {
      await this.prisma.notification.create({
        data: {
          recipientId: input.recipientId,
          type: input.type,
          actorId: input.actorId,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          title: input.title,
          message: input.message,
          eventId: input.eventId,
          deliveryKey: input.deliveryKey,
          createdAt: input.createdAt,
        },
      });
    } catch (error) {
      if (isDeliveryKeyConflict(error)) {
        return;
      }
      throw error;
    }
  }
}

interface ParsedCoverIssueReported {
  readonly eventId: string;
  readonly userId: string;
  readonly bookId: string;
  readonly reportId: string;
  readonly issueType: CoverIssueType;
  readonly bookTitle: string | null;
  readonly occurredAt: string;
}

function parseCoverIssueReportedPayload(
  payload: LibrisDomainEventPayload,
  eventId: string,
): ParsedCoverIssueReported {
  if (!UUID_PATTERN.test(eventId)) {
    throw new PermanentEventError('invalid cover-report eventId');
  }

  if (payload.eventVersion !== COVER_ISSUE_REPORTED_EVENT_VERSION) {
    throw new PermanentEventError(
      `unsupported CoverIssueReported event version ${String(payload.eventVersion)}`,
    );
  }

  if (
    typeof payload.eventType === 'string' &&
    payload.eventType !== COVER_ISSUE_REPORTED_ROUTING_KEY
  ) {
    throw new PermanentEventError('CoverIssueReported eventType mismatch');
  }

  const reportId = payload.reportId;
  const bookId = payload.bookId;
  const userId = payload.userId;
  const issueType = payload.issueType;

  if (typeof reportId !== 'string' || !UUID_PATTERN.test(reportId)) {
    throw new PermanentEventError('CoverIssueReported missing reportId');
  }
  if (typeof bookId !== 'string' || !UUID_PATTERN.test(bookId)) {
    throw new PermanentEventError('CoverIssueReported missing bookId');
  }
  if (typeof userId !== 'string' || !UUID_PATTERN.test(userId)) {
    throw new PermanentEventError('CoverIssueReported missing reporter userId');
  }
  if (!isCoverIssueType(issueType)) {
    throw new PermanentEventError('CoverIssueReported invalid issueType');
  }

  // occurredAt is validated when creating notifications.
  parseOccurredAt(payload.occurredAt);

  let bookTitle: string | null = null;
  if (payload.bookTitle !== undefined && payload.bookTitle !== null) {
    if (typeof payload.bookTitle !== 'string') {
      throw new PermanentEventError('CoverIssueReported invalid bookTitle');
    }
    bookTitle = payload.bookTitle;
  }

  return {
    eventId,
    userId,
    bookId,
    reportId,
    issueType,
    bookTitle,
    occurredAt: payload.occurredAt,
  };
}

function isCoverIssueType(value: unknown): value is CoverIssueType {
  return (
    typeof value === 'string' &&
    (COVER_ISSUE_TYPES as readonly string[]).includes(value)
  );
}

function buildCoverIssueNotificationCopy(report: ParsedCoverIssueReported): {
  title: string;
  message: string;
} {
  const title = 'Cover report';
  const issueLabel = coverIssueLabel(report.issueType);
  const bookLabel =
    report.bookTitle !== null && report.bookTitle.trim().length > 0
      ? report.bookTitle.trim()
      : null;
  const message =
    bookLabel !== null ? `${issueLabel} on ${bookLabel}` : `${issueLabel} reported`;
  return {
    title,
    message: truncate(message, 500),
  };
}

function coverIssueLabel(issueType: CoverIssueType): string {
  switch (issueType) {
    case 'MISSING':
      return 'Missing cover';
    case 'INCORRECT':
      return 'Incorrect cover';
    case 'WRONG_EDITION':
      return 'Wrong edition cover';
    case 'OTHER':
      return 'Other cover issue';
  }
}

function truncate(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }
  return value.slice(0, max - 1) + '…';
}

function buildActivityNotification(
  routingKey: NotificationConsumerRoutingKey,
  payload: LibrisDomainEventPayload,
): {
  type: NotificationType;
  resourceType: NotificationResourceType;
  resourceId: string;
  title: string;
  message: string;
} | null {
  const bookId = payload.bookId;
  if (typeof bookId !== 'string') {
    throw new PermanentEventError('activity event missing bookId');
  }

  switch (routingKey) {
    case READING_STARTED_ROUTING_KEY:
      // Prefer catalog book id so the web app can deep-link to /books/:id.
      return {
        type: 'READING_STARTED',
        resourceType: 'BOOK',
        resourceId: bookId,
        title: 'Started reading',
        message: 'A reader you follow started a book',
      };
    case BOOK_COMPLETED_ROUTING_KEY:
      return {
        type: 'BOOK_COMPLETED',
        resourceType: 'BOOK',
        resourceId: bookId,
        title: 'Finished a book',
        message: 'A reader you follow finished a book',
      };
    case REVIEW_PUBLISHED_ROUTING_KEY:
      return {
        type: 'REVIEW_PUBLISHED',
        resourceType: 'BOOK',
        resourceId: bookId,
        title: 'New review',
        message: 'A reader you follow published a review',
      };
    default:
      return null;
  }
}

function parseOccurredAt(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new PermanentEventError('invalid occurredAt');
  }
  return date;
}

function isDeliveryKeyConflict(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return (
      target.includes('delivery_key') ||
      target.includes('notifications_delivery_key_key')
    );
  }
  if (typeof target === 'string') {
    return target.includes('delivery_key');
  }
  // Without an identifiable target, do not assume delivery_key — propagate.
  return false;
}
