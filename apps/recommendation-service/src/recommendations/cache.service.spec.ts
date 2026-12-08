import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CacheService } from './cache.service.js';

describe('CacheService', () => {
  const prisma = {
    recommendationCache: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };

  let service: CacheService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CacheService(
      prisma as never,
      { cacheTtlMs: 60_000 } as never,
    );
  });

  it('invalidateAll deletes every cache row', async () => {
    await service.invalidateAll();
    expect(prisma.recommendationCache.deleteMany).toHaveBeenCalledWith();
  });

  it('invalidateCover clears all caches (embedded cover URLs)', async () => {
    await service.invalidateCover('book-id', 'volume-id');
    expect(prisma.recommendationCache.deleteMany).toHaveBeenCalledWith();
  });

  it('invalidateUser scopes deletion by userId', async () => {
    await service.invalidateUser('user-1');
    expect(prisma.recommendationCache.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
    });
  });
});