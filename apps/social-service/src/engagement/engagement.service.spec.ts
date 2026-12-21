import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import type { BlockQueryService } from '../friendship/block-query.service.js';
import type { FriendQueryService } from '../friendship/friend-query.service.js';
import type { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { decodeCursor } from '../social/dto/cursor.js';
import type { UserServiceClient } from '../user-service/user-service.client.js';
import type { ActivityAccessService } from './activity-access.service.js';
import { EngagementService } from './engagement.service.js';
import type { EngagementSettings } from './engagement.settings.js';
import { ACTIVITY_COMMENTED_EVENT_TYPE } from './events/activity-commented.event.js';
import { ACTIVITY_LIKED_EVENT_TYPE } from './events/activity-liked.event.js';

const OWNER = '0192f5a0-0000-7000-8000-000000000001';
const FRIEND = '0192f5a0-0000-7000-8000-000000000002';
const OTHER_FRIEND = '0192f5a0-0000-7000-8000-000000000003';
const ACTIVITY = '0192f5a0-0000-7000-8000-0000000000a1';
const OTHER_ACTIVITY = '0192f5a0-0000-7000-8000-0000000000a2';
const COMMENT = '0192f5a0-0000-7000-8000-0000000000c1';

const activity = {
  id: ACTIVITY,
  actorId: OWNER,
  activityType: 'BOOK_COMPLETED',
  deletedAt: null,
};

function commentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: COMMENT,
    activityId: ACTIVITY,
    authorId: FRIEND,
    body: 'Loved it',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    editedAt: null,
    ...overrides,
  };
}

/** Routes tagged-template raw queries by the table they count. */
function rawCounts(likes: CountRows = [], comments: CountRows = []) {
  return vi.fn((strings: TemplateStringsArray) => {
    const sql = strings.join('?');
    if (sql.includes('FROM activity_likes')) {
      return Promise.resolve(likes);
    }
    if (sql.includes('FROM activity_comments')) {
      return Promise.resolve(comments);
    }
    return Promise.resolve([]);
  });
}
type CountRows = Array<{ activityId: string; count: number }>;

describe('EngagementService', () => {
  let tx: {
    $executeRaw: ReturnType<typeof vi.fn>;
    $queryRaw: ReturnType<typeof vi.fn>;
    activityLike: {
      createMany: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    activityComment: {
      count: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };
  let prisma: {
    $transaction: ReturnType<typeof vi.fn>;
    $queryRaw: ReturnType<typeof vi.fn>;
    activityLike: {
      findMany: ReturnType<typeof vi.fn>;
    };
    activityComment: {
      count: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
  };
  let access: {
    requireVisible: ReturnType<typeof vi.fn>;
    requireEngageableLocked: ReturnType<typeof vi.fn>;
  };
  let settings: {
    enabled: boolean;
    commentRateLimit: number;
    commentRateWindowMs: number;
  };
  let outbox: { enqueue: ReturnType<typeof vi.fn> };
  let users: { getProfilesBatch: ReturnType<typeof vi.fn> };
  let blocks: {
    hiddenPeerIds: ReturnType<typeof vi.fn>;
    hiddenIdsAmong: ReturnType<typeof vi.fn>;
  };
  let friends: { friendIdsAmong: ReturnType<typeof vi.fn> };
  let service: EngagementService;

  beforeEach(() => {
    tx = {
      $executeRaw: vi.fn().mockResolvedValue(0),
      $queryRaw: rawCounts([{ activityId: ACTIVITY, count: 1 }]),
      activityLike: {
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      activityComment: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue(commentRow()),
        findUnique: vi.fn().mockResolvedValue(commentRow()),
        update: vi.fn((args: { data: Record<string, unknown> }) =>
          Promise.resolve(commentRow(args.data)),
        ),
      },
    };
    prisma = {
      $transaction: vi.fn((fn: (client: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
      $queryRaw: rawCounts(),
      activityLike: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      activityComment: {
        count: vi.fn().mockResolvedValue(0),
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn(),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    access = {
      requireVisible: vi.fn().mockResolvedValue(activity),
      requireEngageableLocked: vi.fn().mockResolvedValue(activity),
    };
    settings = { enabled: true, commentRateLimit: 3, commentRateWindowMs: 60_000 };
    outbox = { enqueue: vi.fn().mockResolvedValue({ id: 'evt' }) };
    users = { getProfilesBatch: vi.fn().mockResolvedValue(new Map()) };
    blocks = {
      hiddenPeerIds: vi.fn().mockResolvedValue([]),
      hiddenIdsAmong: vi.fn().mockResolvedValue(new Set()),
    };
    friends = { friendIdsAmong: vi.fn().mockResolvedValue(new Set()) };
    service = new EngagementService(
      prisma as unknown as PrismaService,
      access as unknown as ActivityAccessService,
      settings as EngagementSettings,
      outbox as unknown as OutboxWriterService,
      users as unknown as UserServiceClient,
      blocks as unknown as BlockQueryService,
      friends as unknown as FriendQueryService,
    );
  });

  it('rejects every mutation while disabled', async () => {
    settings.enabled = false;
    await expect(service.like(FRIEND, ACTIVITY)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(
      service.addComment(FRIEND, ACTIVITY, 'hi', 'Bearer x'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.summarize(FRIEND, [activity])).resolves.toBeNull();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  describe('likes', () => {
    it('records a like and emits ActivityLiked in the same transaction', async () => {
      const result = await service.like(FRIEND, ACTIVITY);

      expect(access.requireEngageableLocked).toHaveBeenCalledWith(
        tx,
        FRIEND,
        ACTIVITY,
      );
      expect(tx.activityLike.createMany).toHaveBeenCalledWith({
        data: [{ id: expect.any(String), activityId: ACTIVITY, userId: FRIEND }],
        skipDuplicates: true,
      });
      expect(outbox.enqueue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ eventType: ACTIVITY_LIKED_EVENT_TYPE }),
      );
      expect(result).toEqual({ activityId: ACTIVITY, liked: true, likeCount: 1 });
    });

    it('is idempotent: a duplicate like emits no second event', async () => {
      tx.activityLike.createMany.mockResolvedValue({ count: 0 });
      const result = await service.like(FRIEND, ACTIVITY);
      expect(outbox.enqueue).not.toHaveBeenCalled();
      expect(result.liked).toBe(true);
    });

    it('handles concurrent duplicate likes without errors or extra events', async () => {
      let inserted = false;
      tx.activityLike.createMany.mockImplementation(async () => {
        const count = inserted ? 0 : 1;
        inserted = true;
        return { count };
      });

      const results = await Promise.all(
        Array.from({ length: 5 }, () => service.like(FRIEND, ACTIVITY)),
      );

      expect(results.every((r) => r.liked)).toBe(true);
      expect(outbox.enqueue).toHaveBeenCalledTimes(1);
    });

    it('does not notify the owner about liking their own activity', async () => {
      await service.like(OWNER, ACTIVITY);
      expect(outbox.enqueue).not.toHaveBeenCalled();
    });

    it('returns a like count that excludes likes hidden by blocks', async () => {
      tx.$queryRaw = rawCounts([{ activityId: ACTIVITY, count: 4 }]);
      const result = await service.like(FRIEND, ACTIVITY);

      expect(result.likeCount).toBe(4);
      const [strings, ...values] = tx.$queryRaw.mock.calls[0]! as [
        TemplateStringsArray,
        ...unknown[],
      ];
      const sql = strings.join('?');
      expect(sql).toContain('FROM activity_likes');
      expect(sql).toContain('user_blocks');
      expect(sql).toContain('a.actor_id');
      expect(values).toContain(FRIEND);
    });

    it('unlike removes only the caller’s like', async () => {
      tx.$queryRaw = rawCounts([]);
      const result = await service.unlike(FRIEND, ACTIVITY);
      expect(tx.activityLike.deleteMany).toHaveBeenCalledWith({
        where: { activityId: ACTIVITY, userId: FRIEND },
      });
      expect(result).toEqual({ activityId: ACTIVITY, liked: false, likeCount: 0 });
    });

    it('propagates the friend-only denial', async () => {
      access.requireEngageableLocked.mockRejectedValue(new NotFoundException());
      await expect(service.like(OTHER_FRIEND, ACTIVITY)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(tx.activityLike.createMany).not.toHaveBeenCalled();
    });
  });

  describe('comments', () => {
    it('creates a comment and emits ActivityCommented without the body', async () => {
      const dto = await service.addComment(FRIEND, ACTIVITY, 'Loved it', 'Bearer x');

      expect(tx.activityComment.create).toHaveBeenCalledWith({
        data: { activityId: ACTIVITY, authorId: FRIEND, body: 'Loved it' },
      });
      const event = outbox.enqueue.mock.calls[0]![1];
      expect(event.eventType).toBe(ACTIVITY_COMMENTED_EVENT_TYPE);
      const payload = event.buildPayload({
        eventId: 'e',
        occurredAt: new Date(),
      });
      expect(payload).not.toHaveProperty('body');
      expect(payload).toMatchObject({
        userId: FRIEND,
        activityOwnerId: OWNER,
        commentId: COMMENT,
      });
      expect(dto).toMatchObject({ canEdit: true, canDelete: true });
    });

    it('does not emit an event for the owner commenting on their own activity', async () => {
      tx.activityComment.create.mockResolvedValue(commentRow({ authorId: OWNER }));
      await service.addComment(OWNER, ACTIVITY, 'Notes', 'Bearer x');
      expect(outbox.enqueue).not.toHaveBeenCalled();
    });

    it('keeps a committed comment when profile enrichment fails', async () => {
      users.getProfilesBatch.mockRejectedValue(new Error('down'));
      const dto = await service.addComment(FRIEND, ACTIVITY, 'Hi', 'Bearer x');
      expect(dto.author.displayName).toBe('Unknown reader');
    });

    it('only lets the author edit a comment', async () => {
      await expect(
        service.editComment(OWNER, ACTIVITY, COMMENT, 'changed', 'Bearer x'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tx.activityComment.update).not.toHaveBeenCalled();

      const dto = await service.editComment(
        FRIEND,
        ACTIVITY,
        COMMENT,
        'changed',
        'Bearer x',
      );
      expect(dto.body).toBe('changed');
      expect(dto.editedAt).not.toBeNull();
    });

    it('rejects editing a comment through a different activity id (IDOR)', async () => {
      tx.activityComment.findUnique.mockResolvedValue(
        commentRow({ activityId: OTHER_ACTIVITY }),
      );
      await expect(
        service.editComment(FRIEND, ACTIVITY, COMMENT, 'x', 'Bearer x'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lets the author or activity owner delete, and nobody else', async () => {
      prisma.activityComment.findUnique.mockResolvedValue({
        ...commentRow(),
        activity: { actorId: OWNER },
      });

      await service.deleteComment(FRIEND, ACTIVITY, COMMENT);
      await service.deleteComment(OWNER, ACTIVITY, COMMENT);
      expect(prisma.activityComment.deleteMany).toHaveBeenCalledTimes(2);

      await expect(
        service.deleteComment(OTHER_FRIEND, ACTIVITY, COMMENT),
      ).rejects.toBeInstanceOf(ForbiddenException);

      access.requireVisible.mockRejectedValue(new NotFoundException());
      await expect(
        service.deleteComment(OTHER_FRIEND, ACTIVITY, COMMENT),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.activityComment.deleteMany).toHaveBeenCalledTimes(2);
    });

    it('rejects deleting a comment through a different activity id (IDOR)', async () => {
      prisma.activityComment.findUnique.mockResolvedValue({
        ...commentRow({ activityId: OTHER_ACTIVITY }),
        activity: { actorId: FRIEND },
      });
      await expect(
        service.deleteComment(FRIEND, ACTIVITY, COMMENT),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.activityComment.deleteMany).not.toHaveBeenCalled();
    });

    it('hides comments by readers blocked with the activity owner as well as the viewer', async () => {
      blocks.hiddenPeerIds.mockImplementation(async (userId: string) =>
        userId === FRIEND ? ['0192f5a0-0000-7000-8000-0000000000f1'] : [OTHER_FRIEND],
      );

      await service.listComments(FRIEND, ACTIVITY, { limit: 10 }, 'Bearer x');

      expect(blocks.hiddenPeerIds).toHaveBeenCalledWith(FRIEND);
      expect(blocks.hiddenPeerIds).toHaveBeenCalledWith(OWNER);
      const where = prisma.activityComment.findMany.mock.calls[0]![0].where;
      expect(where.authorId.notIn).toEqual(
        expect.arrayContaining(['0192f5a0-0000-7000-8000-0000000000f1', OTHER_FRIEND]),
      );
    });

    describe('per-user comment rate limit', () => {
      it('counts the author’s recent comments under a per-user lock before the pair lock', async () => {
        await service.addComment(FRIEND, ACTIVITY, 'hi', 'Bearer x');

        const [lockStrings, lockKey] = tx.$executeRaw.mock.calls[0]! as [
          TemplateStringsArray,
          string,
        ];
        expect(lockStrings.join('?')).toContain('pg_advisory_xact_lock');
        expect(lockKey).toBe(`activity-comment-rate:${FRIEND}`);
        expect(tx.activityComment.count).toHaveBeenCalledWith({
          where: { authorId: FRIEND, createdAt: { gte: expect.any(Date) } },
        });
        expect(tx.$executeRaw.mock.invocationCallOrder[0]!).toBeLessThan(
          access.requireEngageableLocked.mock.invocationCallOrder[0]!,
        );
      });

      it('rejects with 429 once the limit is reached and writes nothing', async () => {
        tx.activityComment.count.mockResolvedValue(3);

        const error = await service
          .addComment(FRIEND, ACTIVITY, 'hi', 'Bearer x')
          .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(HttpException);
        expect((error as HttpException).getStatus()).toBe(
          HttpStatus.TOO_MANY_REQUESTS,
        );
        expect(tx.activityComment.create).not.toHaveBeenCalled();
        expect(outbox.enqueue).not.toHaveBeenCalled();
      });

      it('allows comments again below the limit', async () => {
        tx.activityComment.count.mockResolvedValue(2);
        await expect(
          service.addComment(FRIEND, ACTIVITY, 'hi', 'Bearer x'),
        ).resolves.toMatchObject({ id: COMMENT });
      });

      it('does not rate-limit edits', async () => {
        tx.activityComment.count.mockResolvedValue(99);
        await expect(
          service.editComment(FRIEND, ACTIVITY, COMMENT, 'changed', 'Bearer x'),
        ).resolves.toMatchObject({ body: 'changed' });
      });
    });

    it('hides comments by blocked readers and pages with a cursor', async () => {
      blocks.hiddenPeerIds.mockResolvedValue([OTHER_FRIEND]);
      prisma.activityComment.findMany.mockResolvedValue([
        commentRow(),
        commentRow({ id: '0192f5a0-0000-7000-8000-0000000000c2' }),
      ]);
      prisma.activityComment.count.mockResolvedValue(2);

      const page = await service.listComments(
        OWNER,
        ACTIVITY,
        { limit: 1 },
        'Bearer x',
      );

      expect(prisma.activityComment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { activityId: ACTIVITY, authorId: { notIn: [OTHER_FRIEND] } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 2,
        }),
      );
      expect(page.items).toHaveLength(1);
      expect(page.items[0]).toMatchObject({ canEdit: false, canDelete: true });
      expect(decodeCursor(page.nextCursor!)).toEqual({
        at: new Date('2026-01-01T00:00:00.000Z'),
        id: COMMENT,
      });
    });

    it('denies listing comments to readers who cannot see the activity', async () => {
      access.requireVisible.mockRejectedValue(new NotFoundException());
      await expect(
        service.listComments(OTHER_FRIEND, ACTIVITY, { limit: 10 }, 'Bearer x'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.activityComment.findMany).not.toHaveBeenCalled();
    });
  });

  describe('summarize (public activity privacy)', () => {
    const STRANGER = '0192f5a0-0000-7000-8000-000000000004';
    const BLOCKED = '0192f5a0-0000-7000-8000-000000000005';
    const OWN_ACTIVITY = '0192f5a0-0000-7000-8000-0000000000a3';
    const STRANGER_ACTIVITY = '0192f5a0-0000-7000-8000-0000000000a4';
    const BLOCKED_ACTIVITY = '0192f5a0-0000-7000-8000-0000000000a5';

    beforeEach(() => {
      prisma.$queryRaw = rawCounts(
        [
          { activityId: ACTIVITY, count: 3 },
          { activityId: OWN_ACTIVITY, count: 1 },
        ],
        [{ activityId: ACTIVITY, count: 2 }],
      );
      prisma.activityLike.findMany.mockResolvedValue([{ activityId: ACTIVITY }]);
    });

    it('returns a summary to an accepted friend', async () => {
      friends.friendIdsAmong.mockResolvedValue(new Set([OWNER]));

      const summary = await service.summarize(FRIEND, [
        { id: ACTIVITY, actorId: OWNER },
      ]);

      expect(summary?.get(ACTIVITY)).toEqual({
        likeCount: 3,
        commentCount: 2,
        likedByViewer: true,
        canInteract: true,
      });
    });

    it('returns a summary to the activity owner', async () => {
      const summary = await service.summarize(OWNER, [
        { id: OWN_ACTIVITY, actorId: OWNER },
      ]);
      expect(summary?.get(OWN_ACTIVITY)).toMatchObject({
        likeCount: 1,
        canInteract: true,
      });
      expect(friends.friendIdsAmong).toHaveBeenCalledWith(OWNER, []);
    });

    it('omits non-friend activities so their engagement is null', async () => {
      friends.friendIdsAmong.mockResolvedValue(new Set([OWNER]));

      const summary = await service.summarize(FRIEND, [
        { id: ACTIVITY, actorId: OWNER },
        { id: STRANGER_ACTIVITY, actorId: STRANGER },
      ]);

      expect(summary?.has(ACTIVITY)).toBe(true);
      expect(summary?.has(STRANGER_ACTIVITY)).toBe(false);
      const [, ...values] = prisma.$queryRaw.mock.calls[0]! as [
        TemplateStringsArray,
        ...unknown[],
      ];
      expect(values[0]).toEqual([ACTIVITY]);
    });

    it('does not query counts at all when no activity is eligible', async () => {
      const summary = await service.summarize(FRIEND, [
        { id: STRANGER_ACTIVITY, actorId: STRANGER },
      ]);
      expect(summary?.size).toBe(0);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(prisma.activityLike.findMany).not.toHaveBeenCalled();
    });

    it('omits activities by a blocked user even if a stale friendship row exists', async () => {
      friends.friendIdsAmong.mockResolvedValue(new Set([BLOCKED]));
      blocks.hiddenIdsAmong.mockResolvedValue(new Set([BLOCKED]));

      const summary = await service.summarize(FRIEND, [
        { id: BLOCKED_ACTIVITY, actorId: BLOCKED },
      ]);
      expect(summary?.has(BLOCKED_ACTIVITY)).toBe(false);
    });

    it('applies the block-aware rule to both like and comment counts', async () => {
      friends.friendIdsAmong.mockResolvedValue(new Set([OWNER]));
      await service.summarize(FRIEND, [{ id: ACTIVITY, actorId: OWNER }]);

      const sqls = prisma.$queryRaw.mock.calls.map((call) =>
        (call[0] as TemplateStringsArray).join('?'),
      );
      expect(sqls).toHaveLength(2);
      for (const sql of sqls) {
        expect(sql).toContain('user_blocks');
        expect(sql).toContain('a.actor_id');
      }
    });
  });
});
