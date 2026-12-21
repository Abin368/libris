import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ACTIVITY_COMMENTED_ROUTING_KEY,
  ACTIVITY_LIKED_ROUTING_KEY,
  NOTIFICATION_CONSUMER_ROUTING_KEYS,
  PermanentEventError,
} from '../events/notification-events.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationDeliveryService } from './notification-delivery.service.js';

const OWNER = '0192f5a0-0000-7000-8000-000000000001';
const FRIEND = '0192f5a0-0000-7000-8000-000000000002';
const ACTIVITY = '0192f5a0-0000-7000-8000-0000000000a1';
const LIKE = '0192f5a0-0000-7000-8000-0000000000b1';
const COMMENT = '0192f5a0-0000-7000-8000-0000000000c1';
const EVENT = '0192f5a0-0000-7000-8000-000000000099';
const EVENT_2 = '0192f5a0-0000-7000-8000-000000000098';

function likedPayload(overrides: Record<string, unknown> = {}) {
  return {
    eventId: EVENT,
    eventType: ACTIVITY_LIKED_ROUTING_KEY,
    eventVersion: 1,
    occurredAt: '2026-12-19T10:00:00.000Z',
    producer: 'social-service',
    aggregateType: 'Activity',
    aggregateId: ACTIVITY,
    userId: FRIEND,
    activityId: ACTIVITY,
    likeId: LIKE,
    activityOwnerId: OWNER,
    activityType: 'REVIEW_PUBLISHED',
    ...overrides,
  };
}

function commentedPayload(overrides: Record<string, unknown> = {}) {
  const { likeId: _likeId, ...base } = likedPayload({
    eventType: ACTIVITY_COMMENTED_ROUTING_KEY,
    activityType: 'BOOK_COMPLETED',
    commentId: COMMENT,
  });
  return { ...base, ...overrides };
}

describe('NotificationDeliveryService activity engagement', () => {
  const prisma = {
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    notification: {
      create: vi.fn(),
      findFirst: vi.fn(),
    },
  };
  let service: NotificationDeliveryService;

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$executeRaw.mockResolvedValue(0);
    prisma.$transaction.mockImplementation(
      (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.notification.create.mockResolvedValue({});
    prisma.notification.findFirst.mockResolvedValue(null);
    service = new NotificationDeliveryService(
      prisma as never,
      { listFollowerIds: vi.fn(), applyFollowEvent: vi.fn() } as never,
      { listAdmins: vi.fn() } as never,
    );
  });

  it('binds both engagement routing keys', () => {
    expect(NOTIFICATION_CONSUMER_ROUTING_KEYS).toEqual(
      expect.arrayContaining([
        ACTIVITY_LIKED_ROUTING_KEY,
        ACTIVITY_COMMENTED_ROUTING_KEY,
      ]),
    );
  });

  it('notifies the activity owner about a like with a per-liker key', async () => {
    await service.handleDomainEvent(
      ACTIVITY_LIKED_ROUTING_KEY,
      likedPayload(),
      EVENT,
    );

    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        recipientId: OWNER,
        actorId: FRIEND,
        type: 'ACTIVITY_LIKED',
        resourceType: 'ACTIVITY',
        resourceId: ACTIVITY,
        message: 'A friend liked your review',
        deliveryKey: `activity-like:${ACTIVITY}:${FRIEND}`,
      }),
    });
  });

  it('collapses an unlike/re-like cycle onto the same delivery key', async () => {
    await service.handleDomainEvent(
      ACTIVITY_LIKED_ROUTING_KEY,
      likedPayload(),
      EVENT,
    );
    await service.handleDomainEvent(
      ACTIVITY_LIKED_ROUTING_KEY,
      likedPayload({ eventId: EVENT_2 }),
      EVENT_2,
    );
    const keys = prisma.notification.create.mock.calls.map(
      (call) => (call[0] as { data: { deliveryKey: string } }).data.deliveryKey,
    );
    expect(new Set(keys).size).toBe(1);
  });

  it('treats a duplicate delivery as already handled', async () => {
    prisma.notification.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['delivery_key'] },
      }),
    );
    await expect(
      service.handleDomainEvent(ACTIVITY_LIKED_ROUTING_KEY, likedPayload(), EVENT),
    ).resolves.toBeUndefined();
  });

  it('never notifies users about their own engagement', async () => {
    await service.handleDomainEvent(
      ACTIVITY_LIKED_ROUTING_KEY,
      likedPayload({ userId: OWNER }),
      EVENT,
    );
    await service.handleDomainEvent(
      ACTIVITY_COMMENTED_ROUTING_KEY,
      commentedPayload({ userId: OWNER }),
      EVENT,
    );
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('notifies about a comment keyed by event and recipient', async () => {
    await service.handleDomainEvent(
      ACTIVITY_COMMENTED_ROUTING_KEY,
      commentedPayload(),
      EVENT,
    );
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'ACTIVITY_COMMENTED',
        recipientId: OWNER,
        resourceId: ACTIVITY,
        message: 'A friend commented on your finished book',
        deliveryKey: `${EVENT}:${OWNER}`,
      }),
    });
  });

  it('skips a comment while an unread one from the same reader exists', async () => {
    prisma.notification.findFirst.mockResolvedValue({ id: 'n1' });
    await service.handleDomainEvent(
      ACTIVITY_COMMENTED_ROUTING_KEY,
      commentedPayload(),
      EVENT,
    );
    expect(prisma.notification.findFirst).toHaveBeenCalledWith({
      where: {
        recipientId: OWNER,
        type: 'ACTIVITY_COMMENTED',
        actorId: FRIEND,
        resourceId: ACTIVITY,
        readAt: null,
      },
      select: { id: true },
    });
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('checks and inserts a comment notification in one locked transaction', async () => {
    await service.handleDomainEvent(
      ACTIVITY_COMMENTED_ROUTING_KEY,
      commentedPayload(),
      EVENT,
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const [strings, key] = prisma.$executeRaw.mock.calls[0]! as [
      TemplateStringsArray,
      string,
    ];
    expect(strings.join('?')).toContain('pg_advisory_xact_lock');
    expect(key).toBe(`activity-comment-notification:${OWNER}:${FRIEND}:${ACTIVITY}`);
    const lock = prisma.$executeRaw.mock.invocationCallOrder[0]!;
    expect(lock).toBeLessThan(prisma.notification.findFirst.mock.invocationCallOrder[0]!);
    expect(prisma.notification.findFirst.mock.invocationCallOrder[0]!).toBeLessThan(
      prisma.notification.create.mock.invocationCallOrder[0]!,
    );
  });

  it('creates one notification for concurrent comment deliveries (modelled lock)', async () => {
    const rows: Array<{ readAt: null }> = [];
    let tail = Promise.resolve();
    prisma.$transaction.mockImplementation(
      async (fn: (tx: typeof prisma) => Promise<unknown>) => {
        const previous = tail;
        let release!: () => void;
        tail = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;
        try {
          return await fn(prisma);
        } finally {
          release();
        }
      },
    );
    prisma.notification.findFirst.mockImplementation(async () =>
      rows.length > 0 ? { id: 'n1' } : null,
    );
    prisma.notification.create.mockImplementation(async () => {
      await Promise.resolve();
      rows.push({ readAt: null });
      return {};
    });

    await Promise.all([
      service.handleDomainEvent(
        ACTIVITY_COMMENTED_ROUTING_KEY,
        commentedPayload(),
        EVENT,
      ),
      service.handleDomainEvent(
        ACTIVITY_COMMENTED_ROUTING_KEY,
        commentedPayload({ eventId: EVENT_2, commentId: LIKE }),
        EVENT_2,
      ),
    ]);

    expect(rows).toHaveLength(1);
  });

  it('treats a redelivered comment event (adapter-shaped P2002) as handled', async () => {
    prisma.$transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
        meta: {
          modelName: 'Notification',
          driverAdapterError: {
            cause: { constraint: { index: 'notifications_delivery_key_key' } },
          },
        },
      }),
    );
    await expect(
      service.handleDomainEvent(
        ACTIVITY_COMMENTED_ROUTING_KEY,
        commentedPayload(),
        EVENT,
      ),
    ).resolves.toBeUndefined();
  });

  it('treats an adapter-shaped duplicate like delivery as handled', async () => {
    prisma.notification.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
        meta: {
          driverAdapterError: {
            cause: { constraint: { fields: ['delivery_key'] } },
          },
        },
      }),
    );
    await expect(
      service.handleDomainEvent(ACTIVITY_LIKED_ROUTING_KEY, likedPayload(), EVENT),
    ).resolves.toBeUndefined();
  });

  it('propagates an unnamed unique violation instead of assuming a duplicate', async () => {
    const unnamed = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: 'test',
    });
    prisma.notification.create.mockRejectedValue(unnamed);
    await expect(
      service.handleDomainEvent(ACTIVITY_LIKED_ROUTING_KEY, likedPayload(), EVENT),
    ).rejects.toBe(unnamed);
  });

  it.each([
    ['missing owner', likedPayload({ activityOwnerId: undefined })],
    ['bad activity id', likedPayload({ activityId: 'nope' })],
    ['unsupported version', likedPayload({ eventVersion: 2 })],
  ])('rejects %s permanently', async (_label, payload) => {
    await expect(
      service.handleDomainEvent(ACTIVITY_LIKED_ROUTING_KEY, payload, EVENT),
    ).rejects.toBeInstanceOf(PermanentEventError);
  });

  it('rejects a comment event without a commentId', async () => {
    await expect(
      service.handleDomainEvent(
        ACTIVITY_COMMENTED_ROUTING_KEY,
        commentedPayload({ commentId: undefined }),
        EVENT,
      ),
    ).rejects.toBeInstanceOf(PermanentEventError);
  });
});
