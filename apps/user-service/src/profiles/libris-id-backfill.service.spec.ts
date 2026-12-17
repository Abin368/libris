import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LibrisIdBackfillService,
  MISSING_LIBRIS_ID_PROFILE_FILTER,
} from './libris-id-backfill.service.js';
import type { ProfilesService } from './profiles.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const USER_ID_2 = '0192f5a0-0000-7000-8000-000000000002';

const profilesDir = dirname(fileURLToPath(import.meta.url));

function candidateWhere(afterId?: string) {
  return {
    AND: [
      MISSING_LIBRIS_ID_PROFILE_FILTER,
      ...(afterId !== undefined ? [{ id: { gt: afterId } }] : []),
    ],
  };
}

describe('LibrisIdBackfillService', () => {
  it('assigns Libris IDs for candidate rows missing libris_id', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: USER_ID }])
      .mockResolvedValueOnce([]);
    const findUnique = vi
      .fn()
      .mockResolvedValueOnce({ librisId: null })
      .mockResolvedValueOnce({ librisId: 'ABCDEFGH' });
    const ensureProfile = vi.fn().mockResolvedValue({
      id: USER_ID,
      librisId: 'ABCDEFGH',
    });

    const service = new LibrisIdBackfillService(
      {
        userProfile: { findMany, findUnique },
      } as unknown as PrismaService,
      { ensureProfile } as unknown as ProfilesService,
    );

    const summary = await service.runBackfill({ batchSize: 10 });

    expect(ensureProfile).toHaveBeenCalledExactlyOnceWith(USER_ID);
    expect(summary).toEqual({
      scanned: 1,
      assigned: 1,
      skipped: 0,
      errors: 0,
      dryRun: false,
      failedUserIds: [],
    });
  });

  it('does not overwrite profiles that already have a libris_id', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: USER_ID }])
      .mockResolvedValueOnce([]);
    const findUnique = vi.fn().mockResolvedValue({ librisId: 'ABCDEFGH' });
    const ensureProfile = vi.fn();

    const service = new LibrisIdBackfillService(
      {
        userProfile: { findMany, findUnique },
      } as unknown as PrismaService,
      { ensureProfile } as unknown as ProfilesService,
    );

    const summary = await service.runBackfill();

    expect(ensureProfile).not.toHaveBeenCalled();
    expect(summary.skipped).toBe(1);
    expect(summary.assigned).toBe(0);
  });

  it('dry-run counts assignable rows without calling ensureProfile', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: USER_ID }])
      .mockResolvedValueOnce([]);
    const findUnique = vi.fn().mockResolvedValue({ librisId: null });
    const ensureProfile = vi.fn();

    const service = new LibrisIdBackfillService(
      {
        userProfile: { findMany, findUnique },
      } as unknown as PrismaService,
      { ensureProfile } as unknown as ProfilesService,
    );

    const summary = await service.runBackfill({ dryRun: true });

    expect(ensureProfile).not.toHaveBeenCalled();
    expect(summary).toMatchObject({
      scanned: 1,
      assigned: 1,
      dryRun: true,
      errors: 0,
    });
  });

  it('targets only missing-ID candidates and advances a stable id cursor', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: USER_ID }, { id: USER_ID_2 }])
      .mockResolvedValueOnce([]);
    const findUnique = vi.fn().mockResolvedValue({ librisId: null });
    const ensureProfile = vi.fn().mockResolvedValue({ librisId: 'ABCDEFGH' });

    const service = new LibrisIdBackfillService(
      {
        userProfile: { findMany, findUnique },
      } as unknown as PrismaService,
      { ensureProfile } as unknown as ProfilesService,
    );

    await service.runBackfill({ batchSize: 2 });

    expect(findMany).toHaveBeenNthCalledWith(1, {
      where: candidateWhere(),
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 2,
    });
    expect(findMany).toHaveBeenNthCalledWith(2, {
      where: candidateWhere(USER_ID_2),
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 2,
    });
    expect(JSON.stringify(findMany.mock.calls)).not.toContain(
      '"librisId":null',
    );
  });

  it('does not scan every profile when no missing-ID candidates exist', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const findUnique = vi.fn();
    const ensureProfile = vi.fn();

    const service = new LibrisIdBackfillService(
      {
        userProfile: { findMany, findUnique },
      } as unknown as PrismaService,
      { ensureProfile } as unknown as ProfilesService,
    );

    const summary = await service.runBackfill({ batchSize: 2 });

    expect(findMany).toHaveBeenCalledExactlyOnceWith({
      where: candidateWhere(),
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 2,
    });
    expect(findUnique).not.toHaveBeenCalled();
    expect(ensureProfile).not.toHaveBeenCalled();
    expect(summary).toMatchObject({
      scanned: 0,
      assigned: 0,
      skipped: 0,
      errors: 0,
    });
  });

  it('validates batch size', async () => {
    const service = new LibrisIdBackfillService(
      {
        userProfile: { findMany: vi.fn(), findUnique: vi.fn() },
      } as unknown as PrismaService,
      { ensureProfile: vi.fn() } as unknown as ProfilesService,
    );

    await expect(service.runBackfill({ batchSize: 0 })).rejects.toBeInstanceOf(
      RangeError,
    );
  });

  it('records failed user ids without throwing', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: USER_ID }])
      .mockResolvedValueOnce([]);
    const findUnique = vi.fn().mockResolvedValue({ librisId: null });
    const ensureProfile = vi.fn().mockRejectedValue(new Error('db'));

    const service = new LibrisIdBackfillService(
      {
        userProfile: { findMany, findUnique },
      } as unknown as PrismaService,
      { ensureProfile } as unknown as ProfilesService,
    );

    const summary = await service.runBackfill();

    expect(summary.errors).toBe(1);
    expect(summary.failedUserIds).toEqual([USER_ID]);
  });

  it('keeps production Prisma queries free of nullable librisId filters', () => {
    const productionFiles = [
      'libris-id-backfill.service.ts',
      'libris-id.allocator.ts',
      'profiles.service.ts',
    ];

    for (const fileName of productionFiles) {
      const source = readFileSync(join(profilesDir, fileName), 'utf8');
      expect(source, fileName).not.toMatch(/librisId:\s*null/);
    }
  });
});
