import { Logger } from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service.js';
import type { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { UserRegistrationBackfillService } from './user-registration-backfill.service.js';

describe('UserRegistrationBackfillService', () => {
  let prisma: {
    user: { findMany: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let outboxWriter: { enqueue: ReturnType<typeof vi.fn> };
  let service: UserRegistrationBackfillService;

  beforeEach(() => {
    prisma = {
      user: { findMany: vi.fn() },
      $transaction: vi.fn(),
    };
    prisma.$transaction.mockImplementation(async (callback) => callback({}));
    outboxWriter = {
      enqueue: vi.fn().mockResolvedValue({ id: 'outbox-1' }),
    };
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    service = new UserRegistrationBackfillService(
      prisma as unknown as PrismaService,
      outboxWriter as unknown as OutboxWriterService,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('pages users and enqueues UserRegistered.v1 per user', async () => {
    const firstBatch = [
      {
        id: 'user-1',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      {
        id: 'user-2',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
      },
    ];
    prisma.user.findMany
      .mockResolvedValueOnce(firstBatch)
      .mockResolvedValueOnce([]);

    const summary = await service.runBackfill({ batchSize: 2 });

    expect(summary).toEqual({ processed: 2, enqueued: 2, errors: 0 });
    expect(outboxWriter.enqueue).toHaveBeenCalledTimes(2);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(2);
  });

  it('counts enqueue failures without throwing', async () => {
    prisma.user.findMany.mockResolvedValueOnce([
      {
        id: 'user-1',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    prisma.user.findMany.mockResolvedValueOnce([]);
    prisma.$transaction.mockRejectedValueOnce(new Error('db down'));

    const summary = await service.runBackfill({ batchSize: 10 });

    expect(summary).toEqual({ processed: 1, enqueued: 0, errors: 1 });
  });
});