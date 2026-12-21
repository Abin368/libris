import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BOOK_COMPLETED_ROUTING_KEY,
  COVER_ISSUE_REPORTED_ROUTING_KEY,
  PermanentEventError,
  READING_STARTED_ROUTING_KEY,
  REVIEW_PUBLISHED_ROUTING_KEY,
  TransientEventError,
  USER_FOLLOWED_ROUTING_KEY,
  USER_UNFOLLOWED_ROUTING_KEY,
  FRIEND_REQUEST_SENT_ROUTING_KEY,
  FRIEND_REQUEST_ACCEPTED_ROUTING_KEY,
} from '../events/notification-events.js';
import {
  ServiceAuthConfigurationError,
  ServiceAuthTransientError,
} from '../s2s/service-auth.errors.js';
import { NotificationDeliveryService } from './notification-delivery.service.js';

const ACTOR = '0192f5a0-0000-7000-8000-000000000001';
const FOLLOWER = '0192f5a0-0000-7000-8000-000000000002';
const BOOK = '0192f5a0-0000-7000-8000-000000000003';
const EVENT = '0192f5a0-0000-7000-8000-000000000099';
const REPORT = '0192f5a0-0000-7000-8000-000000000010';
const ADMIN_A = '0192f5a0-0000-7000-8000-0000000000a1';
const ADMIN_B = '0192f5a0-0000-7000-8000-0000000000a2';

function coverPayload(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    eventId: EVENT,
    eventType: COVER_ISSUE_REPORTED_ROUTING_KEY,
    eventVersion: 1,
    occurredAt: '2026-03-26T12:00:00.000Z',
    producer: 'book-catalog-service',
    aggregateType: 'CoverIssueReport',
    aggregateId: REPORT,
    userId: ACTOR,
    bookId: BOOK,
    reportId: REPORT,
    issueType: 'INCORRECT',
    bookTitle: 'Dune',
    ...overrides,
  };
}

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
  const adminDirectory = {
    listAdmins: vi.fn(),
  };

  let service: NotificationDeliveryService;

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.notification.create.mockResolvedValue({});
    follows.applyFollowEvent.mockResolvedValue(undefined);
    adminDirectory.listAdmins.mockResolvedValue([]);
    service = new NotificationDeliveryService(
      prisma as never,
      follows as never,
      adminDirectory as never,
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

  it('treats matching delivery_key P2002 as success', async () => {
    follows.listFollowerIds.mockResolvedValue([FOLLOWER]);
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

  it('propagates P2002 for a different unique constraint', async () => {
    follows.listFollowerIds.mockResolvedValue([FOLLOWER]);
    const { Prisma } = await import('../generated/prisma/client.js');
    prisma.notification.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['id'] },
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
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('propagates P2002 when the unique target is not identifiable', async () => {
    follows.listFollowerIds.mockResolvedValue([FOLLOWER]);
    const { Prisma } = await import('../generated/prisma/client.js');
    prisma.notification.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
        meta: {},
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
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  describe('CoverIssueReported.v1', () => {
    it('creates a notification for one administrator', async () => {
      adminDirectory.listAdmins.mockResolvedValue([
        { id: ADMIN_A, email: 'admin-a@example.test' },
      ]);

      await service.handleDomainEvent(
        COVER_ISSUE_REPORTED_ROUTING_KEY,
        coverPayload() as never,
        EVENT,
      );

      expect(adminDirectory.listAdmins).toHaveBeenCalledTimes(1);
      expect(follows.listFollowerIds).not.toHaveBeenCalled();
      expect(prisma.notification.create).toHaveBeenCalledTimes(1);
      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            recipientId: ADMIN_A,
            type: 'COVER_ISSUE_REPORTED',
            actorId: ACTOR,
            resourceType: 'COVER_REPORT',
            resourceId: REPORT,
            title: 'Cover report',
            message: 'Incorrect cover on Dune',
            eventId: EVENT,
            deliveryKey: `${EVENT}:${ADMIN_A}`,
          }),
        }),
      );
    });

    it('fans out to multiple administrators with per-admin delivery keys', async () => {
      adminDirectory.listAdmins.mockResolvedValue([
        { id: ADMIN_A, email: 'admin-a@example.test' },
        { id: ADMIN_B, email: 'admin-b@example.test' },
      ]);

      await service.handleDomainEvent(
        COVER_ISSUE_REPORTED_ROUTING_KEY,
        coverPayload({ issueType: 'MISSING', bookTitle: null }) as never,
        EVENT,
      );

      expect(prisma.notification.create).toHaveBeenCalledTimes(2);
      expect(prisma.notification.create).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          data: expect.objectContaining({
            recipientId: ADMIN_A,
            deliveryKey: `${EVENT}:${ADMIN_A}`,
            message: 'Missing cover reported',
          }),
        }),
      );
      expect(prisma.notification.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          data: expect.objectContaining({
            recipientId: ADMIN_B,
            deliveryKey: `${EVENT}:${ADMIN_B}`,
            resourceType: 'COVER_REPORT',
            resourceId: REPORT,
            type: 'COVER_ISSUE_REPORTED',
          }),
        }),
      );
    });

    it('treats duplicate event delivery as idempotent', async () => {
      adminDirectory.listAdmins.mockResolvedValue([
        { id: ADMIN_A, email: 'admin-a@example.test' },
      ]);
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
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload() as never,
          EVENT,
        ),
      ).resolves.toBeUndefined();
    });

    it('retries after partial fan-out without duplicating earlier admins', async () => {
      adminDirectory.listAdmins.mockResolvedValue([
        { id: ADMIN_A, email: 'admin-a@example.test' },
        { id: ADMIN_B, email: 'admin-b@example.test' },
      ]);
      const { Prisma } = await import('../generated/prisma/client.js');
      const conflict = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint',
        {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['delivery_key'] },
        },
      );

      // First attempt: admin A succeeds, admin B fails (DB).
      prisma.notification.create
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(new Error('db unavailable'));

      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload() as never,
          EVENT,
        ),
      ).rejects.toThrow('db unavailable');
      expect(prisma.notification.create).toHaveBeenCalledTimes(2);

      // Retry: admin A already exists (P2002), admin B succeeds.
      prisma.notification.create.mockReset();
      prisma.notification.create
        .mockRejectedValueOnce(conflict)
        .mockResolvedValueOnce({});

      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload() as never,
          EVENT,
        ),
      ).resolves.toBeUndefined();

      expect(prisma.notification.create).toHaveBeenCalledTimes(2);
      expect(prisma.notification.create).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          data: expect.objectContaining({
            deliveryKey: `${EVENT}:${ADMIN_A}`,
          }),
        }),
      );
      expect(prisma.notification.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          data: expect.objectContaining({
            deliveryKey: `${EVENT}:${ADMIN_B}`,
            recipientId: ADMIN_B,
          }),
        }),
      );
    });

    it('completes without notifications when the administrator directory is empty', async () => {
      adminDirectory.listAdmins.mockResolvedValue([]);

      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload() as never,
          EVENT,
        ),
      ).resolves.toBeUndefined();

      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('maps Auth Service timeout/network failures to TransientEventError', async () => {
      adminDirectory.listAdmins.mockRejectedValue(
        new ServiceAuthTransientError('Unable to reach Auth Service'),
      );

      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload() as never,
          EVENT,
        ),
      ).rejects.toBeInstanceOf(TransientEventError);

      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('maps Auth Service 401/403 configuration failures to PermanentEventError', async () => {
      adminDirectory.listAdmins.mockRejectedValue(
        new ServiceAuthConfigurationError(
          'Service client credentials were rejected by Auth Service',
        ),
      );

      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload() as never,
          EVENT,
        ),
      ).rejects.toBeInstanceOf(PermanentEventError);

      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('delivers OTHER issue-type reports to administrators', async () => {
      adminDirectory.listAdmins.mockResolvedValue([
        { id: ADMIN_A, email: 'admin-a@example.test' },
      ]);

      await service.handleDomainEvent(
        COVER_ISSUE_REPORTED_ROUTING_KEY,
        coverPayload({
          issueType: 'OTHER',
          bookTitle: 'Neuromancer',
        }) as never,
        EVENT,
      );

      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'COVER_ISSUE_REPORTED',
            recipientId: ADMIN_A,
            resourceType: 'COVER_REPORT',
            resourceId: REPORT,
            deliveryKey: `${EVENT}:${ADMIN_A}`,
            title: 'Cover report',
            message: 'Other cover issue on Neuromancer',
          }),
        }),
      );
    });

    it('rejects invalid cover-report payloads as permanent failures', async () => {
      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload({ reportId: 'not-a-uuid' }) as never,
          EVENT,
        ),
      ).rejects.toBeInstanceOf(PermanentEventError);

      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload({ issueType: 'UNKNOWN' }) as never,
          EVENT,
        ),
      ).rejects.toBeInstanceOf(PermanentEventError);

      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload({ issueType: 'missing' }) as never,
          EVENT,
        ),
      ).rejects.toBeInstanceOf(PermanentEventError);

      expect(adminDirectory.listAdmins).not.toHaveBeenCalled();
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('rejects unsupported CoverIssueReported event versions', async () => {
      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload({ eventVersion: 2 }) as never,
          EVENT,
        ),
      ).rejects.toBeInstanceOf(PermanentEventError);

      expect(adminDirectory.listAdmins).not.toHaveBeenCalled();
    });

    it('propagates notification database failures for retry', async () => {
      adminDirectory.listAdmins.mockResolvedValue([
        { id: ADMIN_A, email: 'admin-a@example.test' },
      ]);
      prisma.notification.create.mockRejectedValue(new Error('write failed'));

      await expect(
        service.handleDomainEvent(
          COVER_ISSUE_REPORTED_ROUTING_KEY,
          coverPayload() as never,
          EVENT,
        ),
      ).rejects.toThrow('write failed');
    });

    it('uses the correct type, recipient, resource, report id and idempotency key', async () => {
      adminDirectory.listAdmins.mockResolvedValue([
        { id: ADMIN_B, email: 'admin-b@example.test' },
      ]);

      await service.handleDomainEvent(
        COVER_ISSUE_REPORTED_ROUTING_KEY,
        coverPayload({
          issueType: 'WRONG_EDITION',
          bookTitle: 'The Left Hand of Darkness',
        }) as never,
        EVENT,
      );

      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'COVER_ISSUE_REPORTED',
            recipientId: ADMIN_B,
            resourceType: 'COVER_REPORT',
            resourceId: REPORT,
            deliveryKey: `${EVENT}:${ADMIN_B}`,
            message: 'Wrong edition cover on The Left Hand of Darkness',
          }),
        }),
      );
    });
  });

  describe('friend requests', () => {
    const REQUEST = '0192f5a0-0000-7000-8000-000000000021';

    it('notifies the recipient when a request is sent', async () => {
      await service.handleDomainEvent(
        FRIEND_REQUEST_SENT_ROUTING_KEY,
        {
          eventId: EVENT,
          eventType: FRIEND_REQUEST_SENT_ROUTING_KEY,
          eventVersion: 1,
          occurredAt: '2026-03-26T12:00:00.000Z',
          producer: 'social-service',
          aggregateType: 'FriendRequest',
          aggregateId: REQUEST,
          userId: ACTOR,
          requestId: REQUEST,
          requesterId: ACTOR,
          recipientId: FOLLOWER,
        },
        EVENT,
      );

      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'FRIEND_REQUEST_SENT',
            recipientId: FOLLOWER,
            actorId: ACTOR,
            deliveryKey: `${EVENT}:${FOLLOWER}`,
          }),
        }),
      );
    });

    it('notifies the original requester when a request is accepted', async () => {
      await service.handleDomainEvent(
        FRIEND_REQUEST_ACCEPTED_ROUTING_KEY,
        {
          eventId: EVENT,
          eventType: FRIEND_REQUEST_ACCEPTED_ROUTING_KEY,
          eventVersion: 1,
          occurredAt: '2026-03-26T12:00:00.000Z',
          producer: 'social-service',
          aggregateType: 'Friendship',
          aggregateId: REQUEST,
          userId: FOLLOWER,
          requestId: REQUEST,
          requesterId: ACTOR,
          recipientId: FOLLOWER,
        },
        EVENT,
      );

      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'FRIEND_REQUEST_ACCEPTED',
            recipientId: ACTOR,
            actorId: FOLLOWER,
            deliveryKey: `${EVENT}:${ACTOR}`,
          }),
        }),
      );
    });

    it('is idempotent on duplicate delivery keys', async () => {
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
          FRIEND_REQUEST_SENT_ROUTING_KEY,
          {
            eventId: EVENT,
            eventType: FRIEND_REQUEST_SENT_ROUTING_KEY,
            eventVersion: 1,
            occurredAt: '2026-03-26T12:00:00.000Z',
            producer: 'social-service',
            aggregateType: 'FriendRequest',
            aggregateId: REQUEST,
            userId: ACTOR,
            requestId: REQUEST,
            requesterId: ACTOR,
            recipientId: FOLLOWER,
          },
          EVENT,
        ),
      ).resolves.toBeUndefined();
    });
  });
});
