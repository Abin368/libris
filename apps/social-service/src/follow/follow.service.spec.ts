import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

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
      deleteMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
  };
  let users: { getProfile: ReturnType<typeof vi.fn> };
  let service: FollowService;

  beforeEach(() => {
    prisma = {
      follow: {
        findUnique: vi.fn(),
        create: vi.fn(),
        deleteMany: vi.fn(),
        count: vi.fn(),
        findMany: vi.fn(),
      },
    };
    users = { getProfile: vi.fn() };
    service = new FollowService(
      prisma as unknown as PrismaService,
      users as unknown as UserServiceClient,
    );
  });

  it('rejects self-follow', async () => {
    await expect(
      service.follow(followerId, followerId, auth),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns created false when already following', async () => {
    users.getProfile.mockResolvedValue({ id: followingId, displayName: 'A', avatarUrl: null });
    prisma.follow.findUnique.mockResolvedValue({ id: 'x' });

    const result = await service.follow(followerId, followingId, auth);
    expect(result).toEqual({ created: false });
    expect(prisma.follow.create).not.toHaveBeenCalled();
  });

  it('creates a new follow edge', async () => {
    users.getProfile.mockResolvedValue({ id: followingId, displayName: 'A', avatarUrl: null });
    prisma.follow.findUnique.mockResolvedValue(null);
    prisma.follow.create.mockResolvedValue({});

    const result = await service.follow(followerId, followingId, auth);
    expect(result).toEqual({ created: true });
    expect(prisma.follow.create).toHaveBeenCalledWith({
      data: { followerId, followingId },
    });
  });

  it('maps missing profile to 404', async () => {
    users.getProfile.mockRejectedValue(new UserServiceError('NOT_FOUND'));
    await expect(
      service.follow(followerId, followingId, auth),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('unfollow is idempotent', async () => {
    prisma.follow.deleteMany.mockResolvedValue({ count: 0 });
    await service.unfollow(followerId, followingId);
    expect(prisma.follow.deleteMany).toHaveBeenCalledWith({
      where: { followerId, followingId },
    });
  });
});