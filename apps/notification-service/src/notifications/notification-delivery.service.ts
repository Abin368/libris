import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  ACTIVITY_COMMENTED_ROUTING_KEY,
  ACTIVITY_LIKED_ROUTING_KEY,
  BOOK_COMPLETED_ROUTING_KEY,
  COVER_ISSUE_REPORTED_EVENT_VERSION,
  COVER_ISSUE_REPORTED_ROUTING_KEY,
  COVER_ISSUE_TYPES,
  FRIEND_REQUEST_ACCEPTED_ROUTING_KEY,
  FRIEND_REQUEST_SENT_ROUTING_KEY,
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
      routingKey === FRIEND_REQUEST_SENT_ROUTING_KEY ||
      routingKey === FRIEND_REQUEST_ACCEPTED_ROUTING_KEY
    ) {
      await this.handleFriendRequestLifecycle(routingKey, payload, eventId);
      return;
    }

    if (
      routingKey === ACTIVITY_LIKED_ROUTING_KEY ||
      routingKey === ACTIVITY_COMMENTED_ROUTING_KEY
    ) {
      await this.handleActivityEngagement(routingKey, payload, eventId);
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

  private async handleFriendRequestLifecycle(
    routingKey:
      | typeof FRIEND_REQUEST_SENT_ROUTING_KEY
      | typeof FRIEND_REQUEST_ACCEPTED_ROUTING_KEY,
    payload: LibrisDomainEventPayload,
    eventId: string,
  ): Promise<void> {
    const requesterId = payload.requesterId;
    const recipientId = payload.recipientId;
    const requestId = payload.requestId ?? payload.aggregateId;

    if (
      typeof requesterId !== 'string' ||
      !UUID_PATTERN.test(requesterId) ||
      typeof recipientId !== 'string' ||
      !UUID_PATTERN.test(recipientId) ||
      requesterId === recipientId ||
      typeof requestId !== 'string' ||
      !UUID_PATTERN.test(requestId)
    ) {
      throw new PermanentEventError('invalid friend-request identities');
    }

    if (payload.eventVersion !== 1) {
      throw new PermanentEventError('unsupported friend-request event version');
    }

    const sent = routingKey === FRIEND_REQUEST_SENT_ROUTING_KEY;
    const notifyRecipientId = sent ? recipientId : requesterId;
    const actorId = sent ? requesterId : recipientId;

    await this.insertIdempotent({
      recipientId: notifyRecipientId,
      type: sent ? 'FRIEND_REQUEST_SENT' : 'FRIEND_REQUEST_ACCEPTED',
      actorId,
      resourceType: 'USER',
      resourceId: actorId,
      title: sent ? 'Friend request' : 'Friend request accepted',
      message: sent
        ? 'Someone sent you a friend request'
        : 'Someone accepted your friend request',
      eventId,
      deliveryKey: `${eventId}:${notifyRecipientId}`,
      createdAt: parseOccurredAt(payload.occurredAt),
    });
  }

  /**
   * Notifies the activity owner. Spam controls:
   * - a like notifies at most once per (activity, liker), even across
   *   unlike/re-like cycles, via a deterministic delivery key;
   * - a new comment is skipped while the owner still has an unread comment
   *   notification from the same reader on the same activity. The check and
   *   insert run in one transaction under an advisory lock for that
   *   (owner, reader, activity), so concurrent deliveries cannot both insert.
   *
   * Intentional, documented behaviour: notifications are a delivered record
   * and are not retracted. An unlike, a deleted comment, an unfriend or a
   * block after delivery leaves the notification in place. Its copy carries
   * no comment text, and the deep link re-checks friend-only access in Social
   * Service, so a removed or no-longer-visible activity shows as unavailable.
   * This service keeps no block projection; it only learns of engagement that
   * Social Service already authorised at write time.
   */
  private async handleActivityEngagement(
    routingKey:
      | typeof ACTIVITY_LIKED_ROUTING_KEY
      | typeof ACTIVITY_COMMENTED_ROUTING_KEY,
    payload: LibrisDomainEventPayload,
    eventId: string,
  ): Promise<void> {
    const actorId = payload.userId;
    const ownerId = payload.activityOwnerId;
    const activityId = payload.activityId;

    if (
      !isUuid(actorId) ||
      !isUuid(ownerId) ||
      !isUuid(activityId)
    ) {
      throw new PermanentEventError('invalid activity engagement identities');
    }
    if (payload.eventVersion !== 1) {
      throw new PermanentEventError(
        'unsupported activity engagement event version',
      );
    }
    if (actorId === ownerId) {
      return;
    }

    const liked = routingKey === ACTIVITY_LIKED_ROUTING_KEY;
    const subject = activitySubject(payload.activityType);
    const createdAt = parseOccurredAt(payload.occurredAt);

    if (liked) {
      await this.insertIdempotent({
        recipientId: ownerId,
        type: 'ACTIVITY_LIKED',
        actorId,
        resourceType: 'ACTIVITY',
        resourceId: activityId,
        title: 'New like',
        message: `A friend liked ${subject}`,
        eventId,
        deliveryKey: `activity-like:${activityId}:${actorId}`,
        createdAt,
      });
      return;
    }

    if (!isUuid(payload.commentId)) {
      throw new PermanentEventError('ActivityCommented missing commentId');
    }
    const lockKey = `activity-comment-notification:${ownerId}:${actorId}:${activityId}`;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0::bigint))`;
        const unread = await tx.notification.findFirst({
          where: {
            recipientId: ownerId,
            type: 'ACTIVITY_COMMENTED',
            actorId,
            resourceId: activityId,
            readAt: null,
          },
          select: { id: true },
        });
        if (unread !== null) {
          return;
        }
        await tx.notification.create({
          data: {
            recipientId: ownerId,
            type: 'ACTIVITY_COMMENTED',
            actorId,
            resourceType: 'ACTIVITY',
            resourceId: activityId,
            title: 'New comment',
            message: `A friend commented on ${subject}`,
            eventId,
            deliveryKey: `${eventId}:${ownerId}`,
            createdAt,
          },
        });
      });
    } catch (error) {
      if (isDeliveryKeyConflict(error)) {
        return;
      }
      throw error;
    }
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

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function activitySubject(activityType: unknown): string {
  switch (activityType) {
    case 'REVIEW_PUBLISHED':
      return 'your review';
    case 'BOOK_COMPLETED':
      return 'your finished book';
    case 'READING_STARTED':
      return 'the book you started';
    case 'READING_PROGRESS_UPDATED':
      return 'your reading progress';
    default:
      return 'your activity';
  }
}

function parseOccurredAt(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new PermanentEventError('invalid occurredAt');
  }
  return date;
}

const DELIVERY_KEY_NAMES = ['delivery_key', 'notifications_delivery_key_key'];

/**
 * True only for a unique violation on `delivery_key`. Reads both the legacy
 * `meta.target` and the Prisma 7 `pg` driver adapter shape
 * (`meta.driverAdapterError.cause.constraint` with `index` or `fields`).
 * Without an identifiable target, do not assume delivery_key — propagate.
 */
function isDeliveryKeyConflict(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const meta = (error.meta ?? {}) as Record<string, unknown>;
  const names: string[] = [];
  const target = meta.target;
  if (Array.isArray(target)) {
    names.push(...target.filter((t): t is string => typeof t === 'string'));
  } else if (typeof target === 'string') {
    names.push(target);
  }
  const constraint = adapterConstraint(meta.driverAdapterError);
  const index = constraint?.index;
  const fields = constraint?.fields;
  if (typeof index === 'string') {
    names.push(index);
  }
  if (Array.isArray(fields)) {
    names.push(...fields.filter((f): f is string => typeof f === 'string'));
  }
  return names.some((name) =>
    DELIVERY_KEY_NAMES.some((key) => name.replaceAll('"', '').includes(key)),
  );
}

function adapterConstraint(
  adapterError: unknown,
): { index?: unknown; fields?: unknown } | null {
  const cause =
    typeof adapterError === 'object' && adapterError !== null
      ? (adapterError as { cause?: unknown }).cause
      : undefined;
  const constraint =
    typeof cause === 'object' && cause !== null
      ? (cause as { constraint?: unknown }).constraint
      : undefined;
  return typeof constraint === 'object' && constraint !== null
    ? (constraint as { index?: unknown; fields?: unknown })
    : null;
}
