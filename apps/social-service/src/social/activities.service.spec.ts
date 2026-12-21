import { NotFoundException } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';

import type { BookCatalogClient } from '../book-catalog/book-catalog.client.js';
import type { ActivityAccessService } from '../engagement/activity-access.service.js';
import type { EngagementService } from '../engagement/engagement.service.js';
import {
  BOOK_ADDED_TO_LIBRARY_ROUTING_KEY,
  READING_PROGRESS_UPDATED_ROUTING_KEY,
} from '../events/activity-events.js';
import type { FollowService } from '../follow/follow.service.js';
import type { FriendQueryService } from '../friendship/friend-query.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { UserServiceClient } from '../user-service/user-service.client.js';
import {
  ActivitiesService,
  FRIEND_FEED_ACTIVITY_TYPES,
  progressLockKey,
} from './activities.service.js';
import { decodeCursor, encodeCursor } from './dto/cursor.js';

const VIEWER = '0192f5a0-0000-7000-8000-000000000001';
const FRIEND = '0192f5a0-0000-7000-8000-000000000002';
const BLOCKED_FRIEND = '0192f5a0-0000-7000-8000-000000000003';
const ENTRY = '0192f5a0-0000-7000-8000-000000000012';

const basePayload = {
  eventId: '0192f5a0-0000-7000-8000-000000000010',
  eventType: BOOK_ADDED_TO_LIBRARY_ROUTING_KEY,
  eventVersion: 1,
  occurredAt: '2026-01-01T00:00:00.000Z',
  producer: 'reading-service',
  aggregateType: 'LibraryEntry',
  aggregateId: '0192f5a0-0000-7000-8000-000000000011',
  userId: VIEWER,
  bookId: '0192f5a0-0000-7000-8000-000000000020',
  libraryEntryId: ENTRY,
};

function activityRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '0192f5a0-0000-7000-8000-0000000000a1',
    eventId: '0192f5a0-0000-7000-8000-0000000000e1',
    actorId: FRIEND,
    bookId: basePayload.bookId,
    activityType: 'READING_STARTED',
    metadata: {},
    reviewId: null,
    libraryEntryId: ENTRY,
    occurredAt: new Date('2026-01-01T00:00:00.000Z'),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  };
}

describe('ActivitiesService', () => {
  let tx: {
    $executeRaw: ReturnType<typeof vi.fn>;
    activity: {
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };
  let prisma: {
    $transaction: ReturnType<typeof vi.fn>;
    activity: {
      create: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
  };
  let follows: { feedActorIds: ReturnType<typeof vi.fn> };
  let blocks: {
    isHiddenPair: ReturnType<typeof vi.fn>;
    hiddenIdsAmong: ReturnType<typeof vi.fn>;
  };
  let friends: { friendIds: ReturnType<typeof vi.fn> };
  let engagement: { summarize: ReturnType<typeof vi.fn> };
  let access: { requireVisible: ReturnType<typeof vi.fn> };
  let users: { getProfilesBatch: ReturnType<typeof vi.fn> };
  let service: ActivitiesService;

  beforeEach(() => {
    tx = {
      $executeRaw: vi.fn().mockResolvedValue(0),
      activity: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    prisma = {
      $transaction: vi.fn((fn: (client: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
      activity: {
        create: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        count: vi.fn().mockResolvedValue(0),
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    follows = { feedActorIds: vi.fn().mockResolvedValue([VIEWER]) };
    blocks = {
      isHiddenPair: vi.fn().mockResolvedValue(false),
      hiddenIdsAmong: vi.fn().mockResolvedValue(new Set()),
    };
    friends = { friendIds: vi.fn().mockResolvedValue([]) };
    engagement = { summarize: vi.fn().mockResolvedValue(null) };
    access = { requireVisible: vi.fn() };
    users = { getProfilesBatch: vi.fn().mockResolvedValue(new Map()) };
    service = new ActivitiesService(
      prisma as unknown as PrismaService,
      {
        getBooksByIds: vi.fn().mockResolvedValue(new Map()),
      } as unknown as BookCatalogClient,
      users as unknown as UserServiceClient,
      follows as unknown as FollowService,
      blocks as never,
      friends as unknown as FriendQueryService,
      engagement as unknown as EngagementService,
      access as unknown as ActivityAccessService,
    );
  });

  it('swallows duplicate eventId unique violations', async () => {
    const error = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['event_id'] },
    });
    prisma.activity.create.mockRejectedValue(error);

    await expect(
      service.handleDomainEvent(
        BOOK_ADDED_TO_LIBRARY_ROUTING_KEY,
        basePayload,
        basePayload.eventId,
      ),
    ).resolves.toBeUndefined();
  });

  it('feed uses followed actor ids', async () => {
    follows.feedActorIds.mockResolvedValue(['u1', 'u2']);

    await service.getFeed('u1', { limit: 20, offset: 0 }, 'Bearer x');

    expect(prisma.activity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          actorId: { in: ['u1', 'u2'] },
          deletedAt: null,
        },
      }),
    );
  });

  it('hides blocked user activities', async () => {
    blocks.isHiddenPair.mockResolvedValue(true);
    await expect(
      service.getUserActivities(
        'u2',
        { limit: 20, offset: 0 },
        'Bearer x',
        'u1',
      ),
    ).rejects.toThrow();
    expect(prisma.activity.findMany).not.toHaveBeenCalled();
  });

  describe('public activity lists (engagement privacy)', () => {
    const STRANGER = '0192f5a0-0000-7000-8000-000000000004';
    const summary = {
      likeCount: 2,
      commentCount: 1,
      likedByViewer: false,
      canInteract: true,
    };

    it('still returns public items to a non-friend, with engagement null', async () => {
      prisma.activity.findMany.mockResolvedValue([activityRow({ actorId: STRANGER })]);
      prisma.activity.count.mockResolvedValue(1);
      engagement.summarize.mockResolvedValue(new Map());

      const page = await service.getUserActivities(
        STRANGER,
        { limit: 20, offset: 0 },
        'Bearer x',
        VIEWER,
      );

      expect(page.total).toBe(1);
      expect(page.items).toHaveLength(1);
      expect(page.items[0]!.engagement).toBeNull();
      expect(engagement.summarize).toHaveBeenCalledWith(VIEWER, [
        expect.objectContaining({ actorId: STRANGER }),
      ]);
    });

    it('returns the summary to an accepted friend', async () => {
      const row = activityRow({ actorId: FRIEND });
      prisma.activity.findMany.mockResolvedValue([row]);
      engagement.summarize.mockResolvedValue(new Map([[row.id, summary]]));

      const page = await service.getUserActivities(
        FRIEND,
        { limit: 20, offset: 0 },
        'Bearer x',
        VIEWER,
      );
      expect(page.items[0]!.engagement).toEqual(summary);
    });

    it('returns the summary to the owner viewing their own profile', async () => {
      const row = activityRow({ actorId: VIEWER });
      prisma.activity.findMany.mockResolvedValue([row]);
      engagement.summarize.mockResolvedValue(new Map([[row.id, summary]]));

      const page = await service.getUserActivities(
        VIEWER,
        { limit: 20, offset: 0 },
        'Bearer x',
        VIEWER,
      );
      expect(blocks.isHiddenPair).not.toHaveBeenCalled();
      expect(page.items[0]!.engagement).toEqual(summary);
    });

    it('returns 404 to a user blocked in either direction', async () => {
      blocks.isHiddenPair.mockResolvedValue(true);
      await expect(
        service.getUserActivities(
          FRIEND,
          { limit: 20, offset: 0 },
          'Bearer x',
          VIEWER,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(blocks.isHiddenPair).toHaveBeenCalledWith(VIEWER, FRIEND);
    });

    it('applies the same per-item rule on the following feed', async () => {
      const friendRow = activityRow({ actorId: FRIEND });
      const strangerRow = activityRow({
        id: '0192f5a0-0000-7000-8000-0000000000a9',
        actorId: STRANGER,
      });
      follows.feedActorIds.mockResolvedValue([VIEWER, FRIEND, STRANGER]);
      prisma.activity.findMany.mockResolvedValue([friendRow, strangerRow]);
      engagement.summarize.mockResolvedValue(new Map([[friendRow.id, summary]]));

      const page = await service.getFeed(
        VIEWER,
        { limit: 20, offset: 0 },
        'Bearer x',
      );

      expect(page.items.map((item) => item.engagement)).toEqual([summary, null]);
    });
  });

  it('soft-deletes review activities on unpublish', async () => {
    prisma.activity.updateMany.mockResolvedValue({ count: 1 });
    await service.handleDomainEvent(
      'ReviewUnpublished.v1',
      { ...basePayload, reviewId: '0192f5a0-0000-7000-8000-000000000030' },
      basePayload.eventId,
    );
    expect(prisma.activity.updateMany).toHaveBeenCalled();
  });

  describe('friend feed', () => {
    it('limits actors to the viewer and unblocked accepted friends', async () => {
      friends.friendIds.mockResolvedValue([FRIEND, BLOCKED_FRIEND]);
      blocks.hiddenIdsAmong.mockResolvedValue(new Set([BLOCKED_FRIEND]));

      await service.getFriendFeed(VIEWER, { limit: 10 }, 'Bearer x');

      expect(prisma.activity.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            actorId: { in: [VIEWER, FRIEND] },
            activityType: { in: [...FRIEND_FEED_ACTIVITY_TYPES] },
            deletedAt: null,
          },
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          take: 11,
        }),
      );
    });

    it('excludes library-add activities from the friend feed', () => {
      expect(FRIEND_FEED_ACTIVITY_TYPES).not.toContain('BOOK_ADDED_TO_LIBRARY');
    });

    it('returns a keyset cursor only when another page exists', async () => {
      const rows = [
        activityRow({ id: '0192f5a0-0000-7000-8000-0000000000a3' }),
        activityRow({
          id: '0192f5a0-0000-7000-8000-0000000000a2',
          occurredAt: new Date('2025-12-31T00:00:00.000Z'),
        }),
        activityRow(),
      ];
      prisma.activity.findMany.mockResolvedValue(rows);

      const page = await service.getFriendFeed(VIEWER, { limit: 2 }, 'Bearer x');

      expect(page.items.map((item) => item.id)).toEqual([
        '0192f5a0-0000-7000-8000-0000000000a3',
        '0192f5a0-0000-7000-8000-0000000000a2',
      ]);
      expect(decodeCursor(page.nextCursor!)).toEqual({
        at: new Date('2025-12-31T00:00:00.000Z'),
        id: '0192f5a0-0000-7000-8000-0000000000a2',
      });

      prisma.activity.findMany.mockResolvedValue(rows.slice(0, 1));
      const lastPage = await service.getFriendFeed(
        VIEWER,
        { limit: 2 },
        'Bearer x',
      );
      expect(lastPage.nextCursor).toBeNull();
    });

    it('applies the cursor as a strict (occurredAt, id) bound', async () => {
      const cursor = decodeCursor(
        encodeCursor({
          at: new Date('2026-01-01T00:00:00.000Z'),
          id: '0192f5a0-0000-7000-8000-0000000000a2',
        }),
      )!;
      await service.getFriendFeed(VIEWER, { limit: 5, cursor }, 'Bearer x');

      const where = prisma.activity.findMany.mock.calls[0]![0].where;
      expect(where.AND[1]).toEqual({
        OR: [
          { occurredAt: { lt: cursor.at } },
          { occurredAt: cursor.at, id: { lt: cursor.id } },
        ],
      });
    });

    it('enriches actor Libris ID and engagement', async () => {
      prisma.activity.findMany.mockResolvedValue([activityRow()]);
      users.getProfilesBatch.mockResolvedValue(
        new Map([
          [
            FRIEND,
            {
              id: FRIEND,
              librisId: 'LIB-ABC123',
              displayName: 'Ada',
              avatarUrl: null,
            },
          ],
        ]),
      );
      const summary = {
        likeCount: 2,
        commentCount: 1,
        likedByViewer: true,
        canInteract: true,
      };
      engagement.summarize.mockResolvedValue(
        new Map([['0192f5a0-0000-7000-8000-0000000000a1', summary]]),
      );

      const page = await service.getFriendFeed(VIEWER, { limit: 5 }, 'Bearer x');

      expect(page.items[0]!.actor).toEqual({
        id: FRIEND,
        librisId: 'LIB-ABC123',
        displayName: 'Ada',
        avatarUrl: null,
      });
      expect(page.items[0]!.engagement).toEqual(summary);
    });

    it('returns null engagement while the feature is disabled', async () => {
      prisma.activity.findMany.mockResolvedValue([activityRow()]);
      const page = await service.getFriendFeed(VIEWER, { limit: 5 }, 'Bearer x');
      expect(page.items[0]!.engagement).toBeNull();
    });
  });

  describe('activity detail', () => {
    it('delegates the friend-only check before loading anything', async () => {
      access.requireVisible.mockRejectedValue(new NotFoundException());
      await expect(
        service.getActivity(VIEWER, 'a1', 'Bearer x'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(users.getProfilesBatch).not.toHaveBeenCalled();
    });
  });

  describe('reading progress coalescing', () => {
    const progress = (overrides: Record<string, unknown> = {}) => ({
      ...basePayload,
      eventType: READING_PROGRESS_UPDATED_ROUTING_KEY,
      currentPage: 40,
      totalPagesSnapshot: 300,
      occurredAt: '2026-01-02T00:00:00.000Z',
      ...overrides,
    });

    it('inserts the first progress activity under a per-reader-and-book lock', async () => {
      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        progress(),
        basePayload.eventId,
      );

      expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
      expect(tx.$executeRaw.mock.calls[0]![1]).toBe(
        progressLockKey(VIEWER, basePayload.bookId),
      );
      expect(tx.activity.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventId: basePayload.eventId,
          activityType: 'READING_PROGRESS_UPDATED',
          libraryEntryId: ENTRY,
          metadata: {
            currentPage: 40,
            totalPagesSnapshot: 300,
            progressEventAt: '2026-01-02T00:00:00.000Z',
          },
        }),
      });
    });

    it('uses the same lock and scope whether or not libraryEntryId is present', async () => {
      const { libraryEntryId: _omit, ...withoutEntry } = progress();
      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        progress(),
        basePayload.eventId,
      );
      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        withoutEntry,
        '0192f5a0-0000-7000-8000-000000000045',
      );

      const [first, second] = tx.$executeRaw.mock.calls;
      expect(first![1]).toBe(second![1]);
      const scopes = tx.activity.findFirst.mock.calls.map(
        (call) => call[0].where,
      );
      for (const where of scopes) {
        expect(where).toEqual({
          actorId: VIEWER,
          bookId: basePayload.bookId,
          activityType: 'READING_PROGRESS_UPDATED',
          deletedAt: null,
        });
      }
    });

    it('updates the recent activity in place instead of inserting', async () => {
      tx.activity.findFirst.mockResolvedValue(
        activityRow({
          activityType: 'READING_PROGRESS_UPDATED',
          metadata: { currentPage: 20, totalPagesSnapshot: 300 },
          occurredAt: new Date('2026-01-01T23:00:00.000Z'),
        }),
      );

      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        progress(),
        '0192f5a0-0000-7000-8000-000000000044',
      );

      expect(tx.activity.create).not.toHaveBeenCalled();
      expect(tx.activity.update).toHaveBeenCalledWith({
        where: { id: '0192f5a0-0000-7000-8000-0000000000a1' },
        data: {
          metadata: {
            currentPage: 40,
            totalPagesSnapshot: 300,
            progressEventAt: '2026-01-02T00:00:00.000Z',
          },
        },
      });
    });

    it('applies a newer corrected (lower) page to the recent activity', async () => {
      tx.activity.findFirst.mockResolvedValue(
        activityRow({
          activityType: 'READING_PROGRESS_UPDATED',
          metadata: { currentPage: 120 },
          occurredAt: new Date('2026-01-01T23:00:00.000Z'),
        }),
      );

      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        progress({ currentPage: 12 }),
        '0192f5a0-0000-7000-8000-000000000046',
      );

      expect(tx.activity.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { metadata: expect.objectContaining({ currentPage: 12 }) },
        }),
      );
    });

    it('ignores an out-of-order event older than the last applied event', async () => {
      tx.activity.findFirst.mockResolvedValue(
        activityRow({
          activityType: 'READING_PROGRESS_UPDATED',
          metadata: {
            currentPage: 60,
            progressEventAt: '2026-01-02T01:00:00.000Z',
          },
          occurredAt: new Date('2026-01-01T23:00:00.000Z'),
        }),
      );

      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        progress({ currentPage: 45 }),
        '0192f5a0-0000-7000-8000-000000000047',
      );

      expect(tx.activity.update).not.toHaveBeenCalled();
      expect(tx.activity.create).not.toHaveBeenCalled();
    });

    it('ignores a redelivered event that is already reflected', async () => {
      tx.activity.findFirst.mockResolvedValue(
        activityRow({
          activityType: 'READING_PROGRESS_UPDATED',
          metadata: { currentPage: 40 },
          occurredAt: new Date('2026-01-02T00:00:00.000Z'),
        }),
      );

      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        progress(),
        basePayload.eventId,
      );

      expect(tx.activity.create).not.toHaveBeenCalled();
      expect(tx.activity.update).not.toHaveBeenCalled();
    });

    it('only records the event time for an insignificant change after the window', async () => {
      tx.activity.findFirst.mockResolvedValue(
        activityRow({
          activityType: 'READING_PROGRESS_UPDATED',
          metadata: { currentPage: 35, totalPagesSnapshot: 300 },
          occurredAt: new Date('2026-01-01T00:00:00.000Z'),
        }),
      );

      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        progress(),
        basePayload.eventId,
      );

      expect(tx.activity.create).not.toHaveBeenCalled();
      expect(tx.activity.update).toHaveBeenCalledWith({
        where: { id: '0192f5a0-0000-7000-8000-0000000000a1' },
        data: {
          metadata: {
            currentPage: 35,
            totalPagesSnapshot: 300,
            progressEventAt: '2026-01-02T00:00:00.000Z',
          },
        },
      });
    });

    it('does not insert twice when the eventId already exists', async () => {
      tx.activity.findUnique.mockResolvedValue({ id: 'existing' });

      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        progress(),
        basePayload.eventId,
      );

      expect(tx.activity.create).not.toHaveBeenCalled();
    });

    it('treats a unique violation from a racing insert as a duplicate', async () => {
      prisma.$transaction.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['event_id'] },
        }),
      );

      await expect(
        service.handleDomainEvent(
          READING_PROGRESS_UPDATED_ROUTING_KEY,
          progress(),
          basePayload.eventId,
        ),
      ).resolves.toBeUndefined();
    });

    it('recognises the pg driver adapter shape of a duplicate eventId', async () => {
      prisma.$transaction.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
          meta: {
            driverAdapterError: {
              cause: { constraint: { index: 'activities_event_id_key' } },
            },
          },
        }),
      );

      await expect(
        service.handleDomainEvent(
          READING_PROGRESS_UPDATED_ROUTING_KEY,
          progress(),
          basePayload.eventId,
        ),
      ).resolves.toBeUndefined();
    });

    it('propagates an unnamed or unrelated unique violation', async () => {
      const unnamed = new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
      });
      prisma.$transaction.mockRejectedValue(unnamed);

      await expect(
        service.handleDomainEvent(
          READING_PROGRESS_UPDATED_ROUTING_KEY,
          progress(),
          basePayload.eventId,
        ),
      ).rejects.toBe(unnamed);
    });

    it('skips progress events without a positive page', async () => {
      await service.handleDomainEvent(
        READING_PROGRESS_UPDATED_ROUTING_KEY,
        progress({ currentPage: 0 }),
        basePayload.eventId,
      );
      expect(tx.activity.create).not.toHaveBeenCalled();
    });
  });
});
