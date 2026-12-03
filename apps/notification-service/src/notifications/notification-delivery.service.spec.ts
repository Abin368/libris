import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BOOK_COMPLETED_ROUTING_KEY,
  READING_STARTED_ROUTING_KEY,
  REVIEW_PUBLISHED_ROUTING_KEY,
  USER_FOLLOWED_ROUTING_KEY,
  USER_UNFOLLOWED_ROUTING_KEY,
} from '../events/notification-events.js';
import { NotificationDeliveryService } from './notification-delivery.service.js';

const ACTOR = '0192f5a0-0000-7000-8000-000000000001';
const FOLLOWER = '0192f5a0-0000-7000-8000-000000000002';
const BOOK = '0192f5a0-0000-7000-8000-000000000003';
const EVENT = '0192f5a0-0000-7000-8000-000000000099';

describe('NotificationDeliveryService', () => {
  const prisma = {
    notification: {
      create: vi.fn(),
    },
  };
  const follows = {
    listFollowerIds: vi.fn(),
    applyFollowEvent: vi.fn(),
  };

  let service: NotificationDeliveryService;

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.notification.create.mockResolvedValue({});
    follows.applyFollowEvent.mockResolvedValue(undefined);
    service = new NotificationDeliveryService(
      prisma as never,
      follows as never,
    );
  });

  it('creates a follow notification for the followed user only', async () => {
    await service.handleDomainEvent(
      USER_FOLLOWED_ROUTING_KEY,
      {
        eventId: EVENT,
        eventType: USER_FOLLOWED_ROUTING_KEY,
        eventVersion: 1,
        occurredAt: '2026-03-26T12:00:00.000Z',
        producer: 'social-service',
        aggregateType: 'Follow',
        aggregateId: 'agg',
        userId: FOLLOWER,
        followerId: FOLLOWER,
        followingId: ACTOR,
      },
      EVENT,
    );

    expect(follows.applyFollowEvent).toHaveBeenCalled();
    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientId: ACTOR,
          actorId: FOLLOWER,
          deliveryKey: `${EVENT}:${ACTOR}`,
          type: 'USER_FOLLOWED',
        }),
      }),
    );
  });

  it('does not notify on unfollow', async () => {
    await service.handleDomainEvent(
      USER_UNFOLLOWED_ROUTING_KEY,
      {
        eventId: EVENT,
        eventType: USER_UNFOLLOWED_ROUTING_KEY,
        eventVersion: 1,
        occurredAt: '2026-03-26T12:00:00.000Z',
        producer: 'social-service',
        aggregateType: 'Follow',
        aggregateId: 'agg',
        userId: FOLLOWER,
        followerId: FOLLOWER,
        followingId: ACTOR,
      },
      EVENT,
    );
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('fans out activity notifications to followers and skips self', async () => {
    follows.listFollowerIds.mockResolvedValue([FOLLOWER, ACTOR]);

    await service.handleDomainEvent(
      READING_STARTED_ROUTING_KEY,
      {
        eventId: EVENT,
        eventType: READING_STARTED_ROUTING_KEY,
        eventVersion: 1,
        occurredAt: '2026-03-26T12:00:00.000Z',
        producer: 'reading-service',
        aggregateType: 'LibraryEntry',
        aggregateId: 'entry',
        userId: ACTOR,
        bookId: BOOK,
      },
      EVENT,
    );

    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          recipientId: FOLLOWER,
          type: 'READING_STARTED',
          resourceType: 'BOOK',
          resourceId: BOOK,
        }),
      }),
    );
  });

  it('skips rating-only review events', async () => {
    follows.listFollowerIds.mockResolvedValue([FOLLOWER]);
    await service.handleDomainEvent(
      REVIEW_PUBLISHED_ROUTING_KEY,
      {
        eventId: EVENT,
        eventType: REVIEW_PUBLISHED_ROUTING_KEY,
        eventVersion: 1,
        occurredAt: '2026-03-26T12:00:00.000Z',
        producer: 'review-service',
        aggregateType: 'BookReview',
        aggregateId: 'review',
        userId: ACTOR,
        bookId: BOOK,
        hasWrittenReview: false,
      },
      EVENT,
    );
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('notifies followers for written reviews and completed books', async () => {
    follows.listFollowerIds.mockResolvedValue([FOLLOWER]);

    await service.handleDomainEvent(
      REVIEW_PUBLISHED_ROUTING_KEY,
      {
        eventId: EVENT,
        eventType: REVIEW_PUBLISHED_ROUTING_KEY,
        eventVersion: 1,
        occurredAt: '2026-03-26T12:00:00.000Z',
        producer: 'review-service',
        aggregateType: 'BookReview',
        aggregateId: 'review',
        userId: ACTOR,
        bookId: BOOK,
        hasWrittenReview: true,
      },
      EVENT,
    );
    await service.handleDomainEvent(
      BOOK_COMPLETED_ROUTING_KEY,
      {
        eventId: '0192f5a0-0000-7000-8000-000000000098',
        eventType: BOOK_COMPLETED_ROUTING_KEY,
        eventVersion: 1,
        occurredAt: '2026-03-26T12:01:00.000Z',
        producer: 'reading-service',
        aggregateType: 'LibraryEntry',
        aggregateId: 'entry',
        userId: ACTOR,
        bookId: BOOK,
      },
      '0192f5a0-0000-7000-8000-000000000098',
    );

    expect(prisma.notification.create).toHaveBeenCalledTimes(2);
  });

  it('treats duplicate delivery keys as success', async () => {
    follows.listFollowerIds.mockResolvedValue([FOLLOWER]);
    const conflict = Object.assign(new Error('conflict'), {
      code: 'P2002',
      meta: { target: ['delivery_key'] },
    });
    Object.setPrototypeOf(
      conflict,
      // emulate Prisma known request error duck-typing via instanceof in service
      class PrismaClientKnownRequestError extends Error {
        code = 'P2002';
      }.prototype,
    );

    // Force the helper path by throwing a plain object matching the check is hard;
    // instead spy create to resolve after first conflict using real Prisma error shape.
    const { Prisma } = await import('../generated/prisma/client.js');
    prisma.notification.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['delivery_key'] },
      }),
    );

    await expect(
      service.handleDomainEvent(
        READING_STARTED_ROUTING_KEY,
        {
          eventId: EVENT,
          eventType: READING_STARTED_ROUTING_KEY,
          eventVersion: 1,
          occurredAt: '2026-03-26T12:00:00.000Z',
          producer: 'reading-service',
          aggregateType: 'LibraryEntry',
          aggregateId: 'entry',
          userId: ACTOR,
          bookId: BOOK,
        },
        EVENT,
      ),
    ).resolves.toBeUndefined();
  });
});
