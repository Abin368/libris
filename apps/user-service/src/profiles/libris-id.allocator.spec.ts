import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LibrisIdAllocator } from './libris-id.allocator.js';
import {
  generateLibrisIdSuffix,
  LibrisIdCollisionExhaustedError,
  LIBRIS_ID_MAX_GENERATION_ATTEMPTS,
} from './libris-id.js';

vi.mock('./libris-id.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./libris-id.js')>();
  return {
    ...actual,
    generateLibrisIdSuffix: vi.fn(actual.generateLibrisIdSuffix),
  };
});

describe('LibrisIdAllocator', () => {
  const findUnique = vi.fn();
  const prisma = { userProfile: { findUnique } } as never;
  let allocator: LibrisIdAllocator;

  beforeEach(() => {
    findUnique.mockReset();
    vi.mocked(generateLibrisIdSuffix).mockReset();
    allocator = new LibrisIdAllocator(prisma);
  });

  it('returns the first unused suffix', async () => {
    vi.mocked(generateLibrisIdSuffix).mockReturnValue('AAAAAAAA');
    findUnique.mockResolvedValue(null);

    await expect(allocator.allocateUnusedSuffix()).resolves.toBe('AAAAAAAA');
    expect(findUnique).toHaveBeenCalledWith({
      where: { librisId: 'AAAAAAAA' },
      select: { id: true },
    });
  });

  it('retries on collision then succeeds', async () => {
    vi.mocked(generateLibrisIdSuffix)
      .mockReturnValueOnce('AAAAAAAA')
      .mockReturnValueOnce('BBBBBBBB');
    findUnique
      .mockResolvedValueOnce({ id: 'taken' })
      .mockResolvedValueOnce(null);

    await expect(allocator.allocateUnusedSuffix()).resolves.toBe('BBBBBBBB');
    expect(findUnique).toHaveBeenCalledTimes(2);
  });

  it('throws LibrisIdCollisionExhaustedError when all attempts collide', async () => {
    vi.mocked(generateLibrisIdSuffix).mockReturnValue('CCCCCCCC');
    findUnique.mockResolvedValue({ id: 'taken' });

    await expect(allocator.allocateUnusedSuffix()).rejects.toBeInstanceOf(
      LibrisIdCollisionExhaustedError,
    );
    expect(findUnique).toHaveBeenCalledTimes(LIBRIS_ID_MAX_GENERATION_ATTEMPTS);
  });

  it('allocateForInsert retries libris_id conflicts then succeeds', async () => {
    vi.mocked(generateLibrisIdSuffix)
      .mockReturnValueOnce('AAAAAAAA')
      .mockReturnValueOnce('BBBBBBBB');
    findUnique.mockResolvedValue(null);

    const insert = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('conflict'), { code: 'P2002' }))
      .mockResolvedValueOnce({ id: 'ok' });

    const result = await allocator.allocateForInsert(insert, (error) => {
      return error instanceof Error && 'code' in error && error.code === 'P2002';
    });

    expect(result).toEqual({ id: 'ok' });
    expect(insert).toHaveBeenCalledTimes(2);
  });

  it('allocateForInsert exhausts retries on persistent libris_id conflict', async () => {
    vi.mocked(generateLibrisIdSuffix).mockReturnValue('AAAAAAAA');
    findUnique.mockResolvedValue(null);
    const insert = vi.fn().mockRejectedValue({ code: 'P2002' });

    await expect(
      allocator.allocateForInsert(insert, (error) => {
        return (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'P2002'
        );
      }),
    ).rejects.toBeInstanceOf(LibrisIdCollisionExhaustedError);
    expect(insert).toHaveBeenCalledTimes(LIBRIS_ID_MAX_GENERATION_ATTEMPTS);
  });
});
