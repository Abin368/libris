import { randomUUID } from 'node:crypto';

import { ForbiddenException, NotFoundException } from '@nestjs/common';

import type { BookCatalogClient } from './../src/book-catalog/book-catalog.client.js';
import { ActivityAccessService } from './../src/engagement/activity-access.service.js';
import { EngagementService } from './../src/engagement/engagement.service.js';
import type { EngagementSettings } from './../src/engagement/engagement.settings.js';
import { READING_PROGRESS_UPDATED_ROUTING_KEY } from './../src/events/activity-events.js';
import type { FollowService } from './../src/follow/follow.service.js';
import { BlockQueryService } from './../src/friendship/block-query.service.js';
import { FriendQueryService } from './../src/friendship/friend-query.service.js';
import { acquirePairLock, canonicalPair } from './../src/friendship/pair.js';
import type { Prisma } from './../src/generated/prisma/client.js';
import { OutboxWriterService } from './../src/outbox/outbox-writer.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { ActivitiesService } from './../src/social/activities.service.js';
import type { UserServiceClient } from './../src/user-service/user-service.client.js';

/**
 * Runs against a real social_db with the add_activity_engagement migration
 * applied. Opt-in only:
 *
 *   SOCIAL_PERSISTENCE_DATABASE_URL=postgresql://... pnpm --filter social-service test:e2e
 *
 * Rows use random UUIDs and are deleted by ID afterwards; nothing is
 * truncated or reset.
 */
const databaseUrl = process.env.SOCIAL_PERSISTENCE_DATABASE_URL;
const COMMENT_RATE_LIMIT = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!databaseUrl)('Activity engagement persistence (e2e)', () => {
  let prisma: PrismaService;
  let engagement: EngagementService;
  let activities: ActivitiesService;

  const activityIds: string[] = [];
  const friendshipIds: string[] = [];
  const blockIds: string[] = [];
  const entryIds: string[] = [];
  const progressBookIds: string[] = [];

  const owner = randomUUID();
  const friend = randomUUID();
  const secondFriend = randomUUID();
  const stranger = randomUUID();
  const blockedFriend = randomUUID();

  async function befriend(a: string, b: string): Promise<void> {
    const pair = canonicalPair(a, b);
    const row = await prisma.friendship.create({
      data: { userLowId: pair.low, userHighId: pair.high },
    });
    friendshipIds.push(row.id);
  }

  async function createActivity(actorId: string): Promise<string> {
    const row = await prisma.activity.create({
      data: {
        eventId: randomUUID(),
        actorId,
        bookId: randomUUID(),
        activityType: 'BOOK_COMPLETED',
        metadata: {},
        occurredAt: new Date(),
      },
    });
    activityIds.push(row.id);
    return row.id;
  }

  beforeAll(async () => {
    prisma = new PrismaService({ get: () => databaseUrl } as never);
    await prisma.$connect();

    const friends = new FriendQueryService(prisma);
    const blocks = new BlockQueryService(prisma);
    const access = new ActivityAccessService(prisma, friends);
    const users = {
      getProfilesBatch: async () => new Map(),
    } as unknown as UserServiceClient;
    engagement = new EngagementService(
      prisma,
      access,
      {
        enabled: true,
        commentRateLimit: COMMENT_RATE_LIMIT,
        commentRateWindowMs: 60_000,
      } as EngagementSettings,
      new OutboxWriterService(),
      users,
      blocks,
      friends,
    );
    activities = new ActivitiesService(
      prisma,
      { getBooksByIds: async () => new Map() } as unknown as BookCatalogClient,
      users,
      {} as FollowService,
      blocks,
      friends,
      engagement,
      access,
    );

    await befriend(owner, friend);
    await befriend(owner, secondFriend);
    await befriend(owner, blockedFriend);
    const block = await prisma.userBlock.create({
      data: { blockerId: owner, blockedId: blockedFriend },
    });
    blockIds.push(block.id);
  });

  afterAll(async () => {
    const progressRows = await prisma.activity.findMany({
      where: {
        OR: [
          { libraryEntryId: { in: entryIds } },
          { bookId: { in: progressBookIds } },
        ],
      },
      select: { id: true },
    });
    const allActivityIds = [...activityIds, ...progressRows.map((r) => r.id)];
    await prisma.outboxEvent.deleteMany({
      where: { aggregateId: { in: allActivityIds } },
    });
    // Likes and comments cascade with their activity.
    await prisma.activity.deleteMany({ where: { id: { in: allActivityIds } } });
    await prisma.userBlock.deleteMany({ where: { id: { in: blockIds } } });
    await prisma.friendship.deleteMany({ where: { id: { in: friendshipIds } } });
    await prisma.$disconnect();
  });

  it('stores exactly one like and one event under concurrent duplicate likes', async () => {
    const activityId = await createActivity(owner);

    const results = await Promise.all(
      Array.from({ length: 10 }, () => engagement.like(friend, activityId)),
    );

    expect(results.every((r) => r.liked && r.likeCount === 1)).toBe(true);
    expect(await prisma.activityLike.count({ where: { activityId } })).toBe(1);
    expect(
      await prisma.outboxEvent.count({
        where: { aggregateId: activityId, eventType: 'ActivityLiked.v1' },
      }),
    ).toBe(1);
  });

  it('keeps counts consistent under concurrent like and unlike from friends', async () => {
    const activityId = await createActivity(owner);
    await Promise.all([
      engagement.like(friend, activityId),
      engagement.like(secondFriend, activityId),
      engagement.like(owner, activityId),
    ]);
    await Promise.all([
      engagement.unlike(secondFriend, activityId),
      engagement.unlike(secondFriend, activityId),
    ]);
    expect(await prisma.activityLike.count({ where: { activityId } })).toBe(2);
  });

  it('denies strangers and blocked friends', async () => {
    const activityId = await createActivity(owner);
    await expect(engagement.like(stranger, activityId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      engagement.addComment(blockedFriend, activityId, 'hi', 'Bearer x'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      activities.getActivity(blockedFriend, activityId, 'Bearer x'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('enforces comment ownership and activity scoping', async () => {
    const activityId = await createActivity(owner);
    const otherActivityId = await createActivity(owner);
    const comment = await engagement.addComment(
      friend,
      activityId,
      'Great read',
      'Bearer x',
    );

    await expect(
      engagement.editComment(secondFriend, activityId, comment.id, 'x', 'Bearer x'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      engagement.deleteComment(friend, otherActivityId, comment.id),
    ).rejects.toBeInstanceOf(NotFoundException);

    const page = await engagement.listComments(
      secondFriend,
      activityId,
      { limit: 10 },
      'Bearer x',
    );
    expect(page.items.map((c) => c.id)).toEqual([comment.id]);

    await engagement.deleteComment(owner, activityId, comment.id);
    expect(await prisma.activityComment.count({ where: { activityId } })).toBe(0);
  });

  it('rejects blank comment bodies at the database level', async () => {
    const activityId = await createActivity(owner);
    await expect(
      prisma.activityComment.create({
        data: { activityId, authorId: friend, body: '   ' },
      }),
    ).rejects.toThrow();
  });

  it('coalesces concurrent and duplicate progress events into one activity', async () => {
    const libraryEntryId = randomUUID();
    entryIds.push(libraryEntryId);
    const bookId = randomUUID();
    const base = new Date();
    const events = [10, 20, 30, 40, 50].map((page, index) => ({
      eventId: randomUUID(),
      eventType: READING_PROGRESS_UPDATED_ROUTING_KEY,
      eventVersion: 1,
      occurredAt: new Date(base.getTime() + index * 1000).toISOString(),
      producer: 'reading-service',
      aggregateType: 'LibraryEntry',
      aggregateId: libraryEntryId,
      userId: friend,
      bookId,
      libraryEntryId,
      currentPage: page,
      totalPagesSnapshot: 300,
    }));

    await Promise.all(
      [...events, events[0]!].map((event) =>
        activities.handleDomainEvent(
          READING_PROGRESS_UPDATED_ROUTING_KEY,
          event,
          event.eventId,
        ),
      ),
    );

    const rows = await prisma.activity.findMany({ where: { libraryEntryId } });
    expect(rows).toHaveLength(1);
    expect((rows[0]!.metadata as { currentPage: number }).currentPage).toBe(50);
  });

  it('coalesces concurrent events with and without libraryEntryId into one activity', async () => {
    const libraryEntryId = randomUUID();
    entryIds.push(libraryEntryId);
    const bookId = randomUUID();
    progressBookIds.push(bookId);
    const base = new Date();
    const events = [15, 25, 35, 45].map((page, index) => ({
      eventId: randomUUID(),
      eventType: READING_PROGRESS_UPDATED_ROUTING_KEY,
      eventVersion: 1,
      occurredAt: new Date(base.getTime() + index * 1000).toISOString(),
      producer: 'reading-service',
      aggregateType: 'LibraryEntry',
      aggregateId: libraryEntryId,
      userId: secondFriend,
      bookId,
      ...(index % 2 === 0 ? { libraryEntryId } : {}),
      currentPage: page,
      totalPagesSnapshot: 300,
    }));

    await Promise.all(
      events.map((event) =>
        activities.handleDomainEvent(
          READING_PROGRESS_UPDATED_ROUTING_KEY,
          event,
          event.eventId,
        ),
      ),
    );

    const rows = await prisma.activity.findMany({
      where: { actorId: secondFriend, bookId },
    });
    expect(rows).toHaveLength(1);
    expect((rows[0]!.metadata as { currentPage: number }).currentPage).toBe(45);
  });

  describe('races against relationship and activity changes', () => {
    /** Runs `mutate` inside a transaction that holds the pair lock until released. */
    function holdPairLock(
      a: string,
      b: string,
      mutate: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) {
      let release!: () => void;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      const done = prisma.$transaction(
        async (tx) => {
          await acquirePairLock(tx, a, b);
          await mutate(tx);
          await released;
        },
        { timeout: 15_000 },
      );
      return { release, done };
    }

    it('a like queued behind an unfriend is denied once the unfriend commits', async () => {
      const racer = randomUUID();
      await befriend(owner, racer);
      const activityId = await createActivity(owner);
      const pair = canonicalPair(owner, racer);

      const unfriend = holdPairLock(owner, racer, (tx) =>
        tx.friendship.deleteMany({
          where: { userLowId: pair.low, userHighId: pair.high },
        }),
      );
      await sleep(150);
      const like = engagement.like(racer, activityId);
      await sleep(150);
      unfriend.release();
      await unfriend.done;

      await expect(like).rejects.toBeInstanceOf(NotFoundException);
      expect(await prisma.activityLike.count({ where: { activityId } })).toBe(0);
    });

    it('a comment queued behind a block is denied once the block commits', async () => {
      const racer = randomUUID();
      await befriend(owner, racer);
      const activityId = await createActivity(owner);
      const pair = canonicalPair(owner, racer);

      const block = holdPairLock(owner, racer, async (tx) => {
        await tx.friendship.deleteMany({
          where: { userLowId: pair.low, userHighId: pair.high },
        });
        const row = await tx.userBlock.create({
          data: { blockerId: owner, blockedId: racer },
        });
        blockIds.push(row.id);
      });
      await sleep(150);
      const comment = engagement.addComment(racer, activityId, 'hi', 'Bearer x');
      await sleep(150);
      block.release();
      await block.done;

      await expect(comment).rejects.toBeInstanceOf(NotFoundException);
      expect(await prisma.activityComment.count({ where: { activityId } })).toBe(0);
    });

    it('a like queued behind a soft delete is denied once the delete commits', async () => {
      const activityId = await createActivity(owner);
      let release!: () => void;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      const softDelete = prisma.$transaction(
        async (tx) => {
          await tx.activity.update({
            where: { id: activityId },
            data: { deletedAt: new Date() },
          });
          await released;
        },
        { timeout: 15_000 },
      );
      await sleep(150);
      const like = engagement.like(friend, activityId);
      await sleep(150);
      release();
      await softDelete;

      await expect(like).rejects.toBeInstanceOf(NotFoundException);
      expect(await prisma.activityLike.count({ where: { activityId } })).toBe(0);
    });
  });

  it('caps concurrent comments per user without overshooting', async () => {
    const commenter = randomUUID();
    await befriend(owner, commenter);
    const activityId = await createActivity(owner);

    const results = await Promise.allSettled(
      Array.from({ length: COMMENT_RATE_LIMIT + 2 }, (_, i) =>
        engagement.addComment(commenter, activityId, `c${i}`, 'Bearer x'),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    expect(fulfilled).toHaveLength(COMMENT_RATE_LIMIT);
    expect(
      await prisma.activityComment.count({ where: { authorId: commenter } }),
    ).toBe(COMMENT_RATE_LIMIT);
  });

  it('excludes likes from users blocked with the owner, and hides engagement from non-friends', async () => {
    const liker = randomUUID();
    await befriend(owner, liker);
    const activityId = await createActivity(owner);
    await engagement.like(liker, activityId);
    await engagement.like(friend, activityId);

    const block = await prisma.userBlock.create({
      data: { blockerId: owner, blockedId: liker },
    });
    blockIds.push(block.id);

    const forFriend = await engagement.summarize(friend, [
      { id: activityId, actorId: owner },
    ]);
    expect(forFriend?.get(activityId)?.likeCount).toBe(1);

    const forStranger = await engagement.summarize(stranger, [
      { id: activityId, actorId: owner },
    ]);
    expect(forStranger?.has(activityId)).toBe(false);
  });
});
