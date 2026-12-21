import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import type { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { UserServiceClient } from '../user-service/user-service.client.js';
import { UserServiceError } from '../user-service/user-service.errors.js';
import { FollowService } from './follow.service.js';

describe('FollowService', () => {
  const followerId = '0192f5a0-0000-7000-8000-000000000001';
  const followingId = '0192f5a0-0000-7000-8000-000000000002';
  const auth = 'Bearer token';

  let prisma: {
    follow: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
    $executeRaw: ReturnType<typeof vi.fn>;
  };
  let users: { getProfile: ReturnType<typeof vi.fn> };
  let outbox: { enqueue: ReturnType<typeof vi.fn> };
  let service: FollowService;

  beforeEach(() => {
    prisma = {
      follow: {
        findUnique: vi.fn(),
        create: vi.fn(),
        delete: vi.fn(),
        deleteMany: vi.fn(),
        count: vi.fn(),
        findMany: vi.fn(),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      ),
      $executeRaw: vi.fn().mockResolvedValue(1),
    };
    users = { getProfile: vi.fn() };
    outbox = { enqueue: vi.fn().mockResolvedValue({ id: 'evt' }) };
    const blocks = {
      isHiddenPair: vi.fn().mockResolvedValue(false),
      hiddenPeerIds: vi.fn().mockResolvedValue([]),
      hiddenIdsAmong: vi.fn().mockResolvedValue(new Set()),
    };
    service = new FollowService(
      prisma as unknown as PrismaService,
      users as unknown as UserServiceClient,
      outbox as unknown as OutboxWriterService,
      blocks as never,
    );
  });

  it('rejects self-follow', async () => {
    await expect(
      service.follow(followerId, followerId, auth),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns created false when already following without outbox write', async () => {
    users.getProfile.mockResolvedValue({
      id: followingId,
      displayName: 'A',
      avatarUrl: null,
    });
    prisma.follow.findUnique.mockResolvedValue({ id: 'x' });

    const result = await service.follow(followerId, followingId, auth);
    expect(result).toEqual({ created: false });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('creates a new follow edge and enqueues UserFollowed', async () => {
    users.getProfile.mockResolvedValue({
      id: followingId,
      displayName: 'A',
      avatarUrl: null,
    });
    prisma.follow.findUnique.mockResolvedValue(null);
    prisma.follow.create.mockResolvedValue({
      id: 'follow-1',
      followerId,
      followingId,
    });

    const result = await service.follow(followerId, followingId, auth);
    expect(result).toEqual({ created: true });
    expect(prisma.follow.create).toHaveBeenCalledWith({
      data: { followerId, followingId },
    });
    expect(outbox.enqueue).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        eventType: 'UserFollowed.v1',
        aggregateId: 'follow-1',
      }),
    );
  });

  it('maps a blocked pair to 404 without creating a follow', async () => {
    users.getProfile.mockResolvedValue({
      id: followingId,
      displayName: 'A',
      avatarUrl: null,
    });
    const blocks = {
      isHiddenPair: vi.fn().mockResolvedValue(true),
      hiddenPeerIds: vi.fn().mockResolvedValue([]),
      hiddenIdsAmong: vi.fn().mockResolvedValue(new Set()),
    };
    service = new FollowService(
      prisma as unknown as PrismaService,
      users as unknown as UserServiceClient,
      outbox as unknown as OutboxWriterService,
      blocks as never,
    );

    await expect(
      service.follow(followerId, followingId, auth),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.follow.create).not.toHaveBeenCalled();
  });

  it('maps missing profile to 404', async () => {
    users.getProfile.mockRejectedValue(new UserServiceError('NOT_FOUND'));
    await expect(
      service.follow(followerId, followingId, auth),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('unfollow is idempotent when no edge exists', async () => {
    prisma.follow.findUnique.mockResolvedValue(null);
    await service.unfollow(followerId, followingId);
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('unfollow deletes and enqueues UserUnfollowed', async () => {
    prisma.follow.findUnique.mockResolvedValue({
      id: 'follow-1',
      followerId,
      followingId,
    });
    prisma.follow.delete.mockResolvedValue({});

    await service.unfollow(followerId, followingId);
    expect(prisma.follow.delete).toHaveBeenCalledWith({
      where: { id: 'follow-1' },
    });
    expect(outbox.enqueue).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        eventType: 'UserUnfollowed.v1',
        aggregateId: 'follow-1',
      }),
    );
  });
});
