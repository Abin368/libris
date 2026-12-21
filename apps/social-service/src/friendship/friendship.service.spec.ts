import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { FriendshipService } from './friendship.service.js';
import { BlockQueryService } from './block-query.service.js';

const A = '0192f5a0-0000-7000-8000-000000000001';
const B = '0192f5a0-0000-7000-8000-000000000002';
const C = '0192f5a0-0000-7000-8000-000000000003';
const AUTH = 'Bearer token';

type RequestRow = {
  id: string;
  requesterId: string;
  recipientId: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  createdAt: Date;
  updatedAt: Date;
  respondedAt: Date | null;
};

function createHarness() {
  const requests = new Map<string, RequestRow>();
  const friendships = new Map<
    string,
    { id: string; userLowId: string; userHighId: string; createdAt: Date }
  >();
  const blocks = new Map<
    string,
    { id: string; blockerId: string; blockedId: string; createdAt: Date }
  >();
  const follows = new Map<
    string,
    { id: string; followerId: string; followingId: string }
  >();
  const outbox: Array<{ eventType: string }> = [];
  let seq = 0;
  const nextId = () => {
    seq += 1;
    return `0192f5a0-0000-7000-8000-${String(seq).padStart(12, '0')}`;
  };

  const pairKey = (low: string, high: string) => `${low}:${high}`;
  const blockKey = (blocker: string, blocked: string) => `${blocker}:${blocked}`;

  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    friendRequest: {
      create: vi.fn(async ({ data }: { data: Partial<RequestRow> }) => {
        const pending = [...requests.values()].find(
          (row) =>
            row.requesterId === data.requesterId &&
            row.recipientId === data.recipientId &&
            row.status === 'PENDING',
        );
        if (pending) {
          const error = Object.assign(new Error('unique'), { code: 'P2002' });
          throw error;
        }
        const row: RequestRow = {
          id: nextId(),
          requesterId: data.requesterId!,
          recipientId: data.recipientId!,
          status: 'PENDING',
          createdAt: new Date(),
          updatedAt: new Date(),
          respondedAt: null,
        };
        requests.set(row.id, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return requests.get(where.id) ?? null;
      }),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            requesterId: string;
            recipientId: string;
            status: string;
          };
        }) =>
          [...requests.values()].find(
            (row) =>
              row.requesterId === where.requesterId &&
              row.recipientId === where.recipientId &&
              row.status === where.status,
          ) ?? null,
      ),
      findMany: vi.fn(async () => [...requests.values()]),
      count: vi.fn(async () => requests.size),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<RequestRow>;
        }) => {
          const row = requests.get(where.id)!;
          Object.assign(row, data, { updatedAt: new Date() });
          return row;
        },
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            status?: string;
            requesterId?: string;
            recipientId?: string;
            OR?: Array<{ requesterId: string; recipientId: string }>;
          };
          data: Partial<RequestRow>;
        }) => {
          let count = 0;
          for (const row of requests.values()) {
            const matchesOr = where.OR
              ? where.OR.some(
                  (clause) =>
                    row.requesterId === clause.requesterId &&
                    row.recipientId === clause.recipientId,
                )
              : row.requesterId === where.requesterId &&
                row.recipientId === where.recipientId;
            if (
              matchesOr &&
              (where.status === undefined || row.status === where.status)
            ) {
              Object.assign(row, data);
              count += 1;
            }
          }
          return { count };
        },
      ),
    },
    friendship: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { userLowId_userHighId: { userLowId: string; userHighId: string } };
        }) =>
          friendships.get(
            pairKey(
              where.userLowId_userHighId.userLowId,
              where.userLowId_userHighId.userHighId,
            ),
          ) ?? null,
      ),
      findUniqueOrThrow: vi.fn(async (args: never) => {
        const row = await tx.friendship.findUnique(args);
        if (row === null) throw new Error('missing');
        return row;
      }),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { userLowId: string; userHighId: string };
        }) => {
          const key = pairKey(data.userLowId, data.userHighId);
          if (friendships.has(key)) {
            throw Object.assign(new Error('unique'), { code: 'P2002' });
          }
          const row = {
            id: nextId(),
            userLowId: data.userLowId,
            userHighId: data.userHighId,
            createdAt: new Date(),
          };
          friendships.set(key, row);
          return row;
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        for (const [key, row] of friendships) {
          if (row.id === where.id) friendships.delete(key);
        }
      }),
      findMany: vi.fn(async () => [...friendships.values()]),
      count: vi.fn(async () => friendships.size),
    },
    userBlock: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { blockerId_blockedId: { blockerId: string; blockedId: string } };
        }) =>
          blocks.get(
            blockKey(
              where.blockerId_blockedId.blockerId,
              where.blockerId_blockedId.blockedId,
            ),
          ) ?? null,
      ),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            OR: Array<{ blockerId: string; blockedId: string }>;
          };
        }) =>
          [...blocks.values()].find((row) =>
            where.OR.some(
              (clause) =>
                row.blockerId === clause.blockerId &&
                row.blockedId === clause.blockedId,
            ),
          ) ?? null,
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { blockerId: string; blockedId: string };
        }) => {
          const key = blockKey(data.blockerId, data.blockedId);
          if (blocks.has(key)) {
            throw Object.assign(new Error('unique'), { code: 'P2002' });
          }
          const row = {
            id: nextId(),
            blockerId: data.blockerId,
            blockedId: data.blockedId,
            createdAt: new Date(),
          };
          blocks.set(key, row);
          return row;
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        for (const [key, row] of blocks) {
          if (row.id === where.id) blocks.delete(key);
        }
      }),
      findMany: vi.fn(async () => [...blocks.values()]),
      count: vi.fn(async () => blocks.size),
    },
    follow: {
      findMany: vi.fn(async () => [...follows.values()]),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        follows.delete(where.id);
      }),
    },
  };

  let chain = Promise.resolve();
  const prisma = {
    ...tx,
    friendRequest: {
      ...tx.friendRequest,
      findUnique: tx.friendRequest.findUnique,
    },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => {
      const run = chain.then(() => fn(tx));
      chain = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    }),
  };

  const users = {
    getProfile: vi.fn(async (id: string) => ({
      id,
      librisId: 'LB-01234567',
      displayName: 'Reader',
      avatarUrl: null,
      bio: null,
    })),
    getProfileByLibrisId: vi.fn(async () => ({
      id: B,
      librisId: 'LB-01234567',
      displayName: 'Reader',
      avatarUrl: null,
      bio: null,
    })),
    getProfilesBatch: vi.fn(async (ids: string[]) => {
      const map = new Map();
      for (const id of ids) {
        map.set(id, {
          id,
          displayName: 'Reader',
          avatarUrl: null,
        });
      }
      return map;
    }),
    searchProfiles: vi.fn(),
  };

  const outboxWriter = {
    enqueue: vi.fn(async (_tx: unknown, event: { eventType: string }) => {
      outbox.push(event);
      return { id: nextId() };
    }),
  };

  const blockQuery = {
    isHiddenPair: vi.fn(async (viewer: string, other: string) =>
      [...blocks.values()].some(
        (row) =>
          (row.blockerId === viewer && row.blockedId === other) ||
          (row.blockerId === other && row.blockedId === viewer),
      ),
    ),
    hiddenPeerIds: vi.fn(async (viewer: string) =>
      [...blocks.values()]
        .filter((row) => row.blockerId === viewer || row.blockedId === viewer)
        .map((row) => (row.blockerId === viewer ? row.blockedId : row.blockerId)),
    ),
    hiddenIdsAmong: vi.fn(async () => new Set()),
  };

  const service = new FriendshipService(
    prisma as never,
    users as never,
    outboxWriter as never,
    blockQuery as unknown as BlockQueryService,
  );

  return { service, requests, friendships, blocks, follows, outbox, users };
}

describe('FriendshipService', () => {
  it('rejects a self request', async () => {
    const { service } = createHarness();
    await expect(
      service.sendRequest(A, { userId: A }, AUTH),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a pending request and enqueues FriendRequestSent', async () => {
    const { service, requests, outbox } = createHarness();
    const result = await service.sendRequest(A, { userId: B }, AUTH);
    expect(result.created).toBe(true);
    expect(result.body.outcome).toBe('created');
    expect([...requests.values()][0]?.status).toBe('PENDING');
    expect(outbox.map((row) => row.eventType)).toContain('FriendRequestSent.v1');
  });

  it('returns the existing pending request on duplicate send', async () => {
    const { service } = createHarness();
    const first = await service.sendRequest(A, { userId: B }, AUTH);
    const second = await service.sendRequest(A, { userId: B }, AUTH);
    expect(second.created).toBe(false);
    expect(second.body.outcome).toBe('already_pending');
    expect(second.body.requestId).toBe(first.body.requestId);
  });

  it('auto-accepts a reverse pending request', async () => {
    const { service, friendships, requests } = createHarness();
    await service.sendRequest(A, { userId: B }, AUTH);
    const reverse = await service.sendRequest(B, { userId: A }, AUTH);
    expect(reverse.body.outcome).toBe('auto_accepted');
    expect(friendships.size).toBe(1);
    expect([...requests.values()][0]?.status).toBe('ACCEPTED');
  });

  it('serializes simultaneous reverse requests into one friendship', async () => {
    const { service, friendships, requests } = createHarness();
    const [left, right] = await Promise.all([
      service.sendRequest(A, { userId: B }, AUTH),
      service.sendRequest(B, { userId: A }, AUTH),
    ]);
    expect(friendships.size).toBe(1);
    expect(
      [...requests.values()].filter((row) => row.status === 'PENDING'),
    ).toHaveLength(0);
    expect(
      [left.body.outcome, right.body.outcome].includes('auto_accepted') ||
        [left.body.outcome, right.body.outcome].includes('already_friends'),
    ).toBe(true);
  });

  it('lets only the recipient accept', async () => {
    const { service } = createHarness();
    const sent = await service.sendRequest(A, { userId: B }, AUTH);
    await expect(
      service.accept(A, sent.body.requestId!, AUTH),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const accepted = await service.accept(B, sent.body.requestId!, AUTH);
    expect(accepted.status).toBe('ACCEPTED');
  });

  it('double accept is idempotent', async () => {
    const { service, friendships } = createHarness();
    const sent = await service.sendRequest(A, { userId: B }, AUTH);
    const first = await service.accept(B, sent.body.requestId!, AUTH);
    const second = await service.accept(B, sent.body.requestId!, AUTH);
    expect(second.friendshipId).toBe(first.friendshipId);
    expect(friendships.size).toBe(1);
  });

  it('reject and cancel enforce actor rules', async () => {
    const { service } = createHarness();
    const sent = await service.sendRequest(A, { userId: B }, AUTH);
    await expect(service.reject(A, sent.body.requestId!)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.cancel(B, sent.body.requestId!)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await service.reject(B, sent.body.requestId!);
    await expect(
      service.accept(B, sent.body.requestId!, AUTH),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('unfriend is idempotent and sends no extra notification events', async () => {
    const { service, friendships, outbox } = createHarness();
    const sent = await service.sendRequest(A, { userId: B }, AUTH);
    await service.accept(B, sent.body.requestId!, AUTH);
    const before = outbox.length;
    await service.unfriend(A, B);
    await service.unfriend(A, B);
    expect(friendships.size).toBe(0);
    expect(outbox.length).toBe(before);
  });

  it('block removes friendship, cancels requests, and deletes both follows', async () => {
    const harness = createHarness();
    const sent = await harness.service.sendRequest(A, { userId: B }, AUTH);
    await harness.service.accept(B, sent.body.requestId!, AUTH);
    harness.follows.set('f1', { id: 'f1', followerId: A, followingId: B });
    harness.follows.set('f2', { id: 'f2', followerId: B, followingId: A });
    const pending = await harness.service.sendRequest(A, { userId: C }, AUTH);
    expect(pending.body.outcome).toBe('created');

    await harness.service.block(A, B, AUTH);
    expect(harness.friendships.size).toBe(0);
    expect(harness.follows.size).toBe(0);
    expect(
      harness.outbox.filter((row) => row.eventType === 'UserUnfollowed.v1'),
    ).toHaveLength(2);
    expect(harness.outbox.map((row) => row.eventType)).toContain(
      'UserBlocked.v1',
    );

    await expect(
      harness.service.sendRequest(A, { userId: B }, AUTH),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('accept vs block cannot leave both friendship and block', async () => {
    const { service, friendships, blocks } = createHarness();
    const sent = await service.sendRequest(A, { userId: B }, AUTH);
    await Promise.allSettled([
      service.accept(B, sent.body.requestId!, AUTH),
      service.block(A, B, AUTH),
    ]);
    expect(!(friendships.size > 0 && blocks.size > 0)).toBe(true);
  });

  it('accept vs cancel has one terminal outcome', async () => {
    const { service, requests, friendships } = createHarness();
    const sent = await service.sendRequest(A, { userId: B }, AUTH);
    await Promise.allSettled([
      service.accept(B, sent.body.requestId!, AUTH),
      service.cancel(A, sent.body.requestId!),
    ]);
    const status = [...requests.values()][0]?.status;
    expect(status === 'ACCEPTED' || status === 'CANCELLED').toBe(true);
    if (status === 'ACCEPTED') {
      expect(friendships.size).toBe(1);
    } else {
      expect(friendships.size).toBe(0);
    }
  });

  it('cancel is idempotent and only the requester may cancel', async () => {
    const { service, requests } = createHarness();
    const sent = await service.sendRequest(A, { userId: B }, AUTH);
    await service.cancel(A, sent.body.requestId!);
    await service.cancel(A, sent.body.requestId!);
    expect([...requests.values()][0]?.status).toBe('CANCELLED');
  });

  it('duplicate block is idempotent and unblock does not restore friendship', async () => {
    const { service, friendships, blocks } = createHarness();
    const sent = await service.sendRequest(A, { userId: B }, AUTH);
    await service.accept(B, sent.body.requestId!, AUTH);
    const first = await service.block(A, B, AUTH);
    const second = await service.block(A, B, AUTH);
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    await service.unblock(A, B);
    expect(blocks.size).toBe(0);
    expect(friendships.size).toBe(0);
  });
});
