import { LibrisIdBackfillService } from './libris-id-backfill.service.js';
import type { ProfilesService } from './profiles.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const USER_ID = '0192f5a0-0000-7000-8000-000000000001';

describe('LibrisIdBackfillService', () => {
  it('assigns Libris IDs for rows missing libris_id', async () => {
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
    });
  });

  it('skips rows that already have a libris_id', async () => {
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
  });
});