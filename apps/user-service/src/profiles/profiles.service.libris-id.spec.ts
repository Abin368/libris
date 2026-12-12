import { ProfilesService } from './profiles.service.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { LibrisIdAllocator } from './libris-id.allocator.js';

const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const ORIGINAL_SUFFIX = 'ABCDEFGH';

describe('ProfilesService Libris ID immutability', () => {
  it('never writes librisId from PATCH updates', async () => {
    const row = {
      id: USER_ID,
      librisId: ORIGINAL_SUFFIX,
      displayName: 'Reader',
      bio: null,
      avatarUrl: null,
      preferredGenres: [] as string[],
      profileVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const txUpdate = vi.fn().mockResolvedValue({ ...row, displayName: 'New' });
    const $queryRaw = vi.fn().mockResolvedValue([row]);
    const $transaction = vi.fn(async (cb) =>
      cb({
        $queryRaw,
        userProfile: { update: txUpdate },
        outboxEvent: {
          create: vi.fn().mockResolvedValue({ id: 'evt' }),
        },
      }),
    );

    const allocateForInsert = vi.fn();
    const allocator = {
      allocateForInsert,
    } as unknown as LibrisIdAllocator;

    const service = new ProfilesService(
      { $transaction } as unknown as PrismaService,
      new OutboxWriterService(),
      allocator,
    );

    const profile = await service.update(USER_ID, { displayName: 'New' });

    expect(profile.librisId).toBe(ORIGINAL_SUFFIX);
    expect(txUpdate.mock.calls[0][0].data).not.toHaveProperty('librisId');
    expect(allocateForInsert).not.toHaveBeenCalled();
  });
});