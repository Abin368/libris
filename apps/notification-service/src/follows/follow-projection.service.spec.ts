import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  USER_FOLLOWED_ROUTING_KEY,
  USER_UNFOLLOWED_ROUTING_KEY,
} from '../events/notification-events.js';
import { FollowProjectionService } from './follow-projection.service.js';

const FOLLOWER = '0192f5a0-0000-7000-8000-000000000002';
const FOLLOWING = '0192f5a0-0000-7000-8000-000000000001';
const EVENT = '0192f5a0-0000-7000-8000-000000000099';

describe('FollowProjectionService', () => {
  const tx = {
    processedFollowEvent: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    followEdge: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
  };

  const prisma = {
    followEdge: {
      findMany: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<void>) =>
      fn(tx),
    ),
  };

  let service: FollowProjectionService;

  beforeEach(() => {
    vi.clearAllMocks();
    tx.processedFollowEvent.findUnique.mockResolvedValue(null);
    tx.processedFollowEvent.create.mockResolvedValue({});
    tx.followEdge.findUnique.mockResolvedValue(null);
    service = new FollowProjectionService(prisma as never);
  });

  it('lists only active followers', async () => {
    prisma.followEdge.findMany.mockResolvedValue([{ followerId: FOLLOWER }]);
    await expect(service.listFollowerIds(FOLLOWING)).resolves.toEqual([
      FOLLOWER,
    ]);
    expect(prisma.followEdge.findMany).toHaveBeenCalledWith({
      where: { followingId: FOLLOWING, active: true },
      select: { followerId: true },
    });
  });

  it('creates an active edge on follow', async () => {
    await service.applyFollowEvent(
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
        followingId: FOLLOWING,
      },
      EVENT,
    );

    expect(tx.followEdge.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        followerId: FOLLOWER,
        followingId: FOLLOWING,
        active: true,
      }),
    });
  });

  it('stores inactive tombstone when unfollow arrives first', async () => {
    await service.applyFollowEvent(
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
        followingId: FOLLOWING,
      },
      EVENT,
    );

    expect(tx.followEdge.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        active: false,
        followerId: FOLLOWER,
        followingId: FOLLOWING,
      }),
    });
  });

  it('ignores stale follow after newer unfollow tombstone', async () => {
    tx.followEdge.findUnique.mockResolvedValue({
      id: 'edge',
      followerId: FOLLOWER,
      followingId: FOLLOWING,
      active: false,
      lastEventAt: new Date('2026-03-26T13:00:00.000Z'),
    });

    await service.applyFollowEvent(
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
        followingId: FOLLOWING,
      },
      EVENT,
    );

    expect(tx.followEdge.create).not.toHaveBeenCalled();
    expect(tx.followEdge.update).not.toHaveBeenCalled();
    expect(tx.processedFollowEvent.create).toHaveBeenCalled();
  });

  it('skips already processed events', async () => {
    tx.processedFollowEvent.findUnique.mockResolvedValue({ eventId: EVENT });
    await service.applyFollowEvent(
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
        followingId: FOLLOWING,
      },
      EVENT,
    );
    expect(tx.followEdge.create).not.toHaveBeenCalled();
  });
});
