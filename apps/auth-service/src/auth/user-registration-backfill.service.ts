import { Inject, Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { toUserRegisteredOutboxEvent } from './events/user-registered.event.js';

export const DEFAULT_REGISTRATION_BACKFILL_BATCH_SIZE = 100;

export interface UserRegistrationBackfillSummary {
  readonly processed: number;
  readonly enqueued: number;
  readonly errors: number;
}

export interface RunUserRegistrationBackfillOptions {
  readonly batchSize?: number;
  readonly maxBatches?: number;
}

type UserCursor = {
  readonly createdAt: Date;
  readonly id: string;
};

/**
 * One-off helper to enqueue `UserRegistered.v1` for existing auth users.
 *
 * **Do not run without explicit project-owner approval.** This may emit
 * duplicate events; downstream consumers must be idempotent. Logs counts only
 * (never email addresses or secrets).
 */
@Injectable()
export class UserRegistrationBackfillService {
  private readonly logger = new Logger(UserRegistrationBackfillService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OutboxWriterService)
    private readonly outboxWriter: OutboxWriterService,
  ) {}

  async runBackfill(
    options: RunUserRegistrationBackfillOptions = {},
  ): Promise<UserRegistrationBackfillSummary> {
    const batchSize = options.batchSize ?? DEFAULT_REGISTRATION_BACKFILL_BATCH_SIZE;
    if (!Number.isInteger(batchSize) || batchSize < 1) {
      throw new RangeError('batchSize must be a positive integer');
    }

    let processed = 0;
    let enqueued = 0;
    let errors = 0;
    let cursor: UserCursor | undefined;
    let batchesRun = 0;

    while (
      options.maxBatches === undefined || batchesRun < options.maxBatches
    ) {
      const users = await this.prisma.user.findMany({
        take: batchSize,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        ...(cursor === undefined
          ? {}
          : {
              where: {
                OR: [
                  { createdAt: { gt: cursor.createdAt } },
                  {
                    createdAt: cursor.createdAt,
                    id: { gt: cursor.id },
                  },
                ],
              },
            }),
        select: { id: true, createdAt: true },
      });

      if (users.length === 0) {
        break;
      }

      for (const user of users) {
        processed += 1;
        try {
          await this.prisma.$transaction(async (tx) => {
            await this.outboxWriter.enqueue(
              tx,
              toUserRegisteredOutboxEvent({ userId: user.id }),
            );
          });
          enqueued += 1;
        } catch (error) {
          errors += 1;
          this.logger.warn(
            `Backfill enqueue failed for userId=${user.id} (${error instanceof Error ? error.name : 'unknown'})`,
          );
        }
      }

      const last = users.at(-1)!;
      cursor = { createdAt: last.createdAt, id: last.id };
      batchesRun += 1;

      this.logger.log(
        `Backfill progress processed=${processed} enqueued=${enqueued} errors=${errors}`,
      );

      if (users.length < batchSize) {
        break;
      }
    }

    return { processed, enqueued, errors };
  }
}