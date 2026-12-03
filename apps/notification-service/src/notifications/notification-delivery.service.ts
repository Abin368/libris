import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  BOOK_COMPLETED_ROUTING_KEY,
  PermanentEventError,
  READING_STARTED_ROUTING_KEY,
  REVIEW_PUBLISHED_ROUTING_KEY,
  USER_FOLLOWED_ROUTING_KEY,
  USER_UNFOLLOWED_ROUTING_KEY,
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

@Injectable()
export class NotificationDeliveryService {
  private readonly logger = new Logger(NotificationDeliveryService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FollowProjectionService)
    private readonly follows: FollowProjectionService,
  ) {}

  async handleDomainEvent(
    routingKey: NotificationConsumerRoutingKey,
    payload: LibrisDomainEventPayload,
    eventId: string,
  ): Promise<void> {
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
  return true;
}
