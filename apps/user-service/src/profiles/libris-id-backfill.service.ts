import { Inject, Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { ProfilesService } from './profiles.service.js';

export const DEFAULT_LIBRIS_ID_BACKFILL_BATCH_SIZE = 100;

export interface LibrisIdBackfillSummary {
  readonly scanned: number;
  readonly assigned: number;
  readonly skipped: number;
  readonly errors: number;
}

export interface RunLibrisIdBackfillOptions {
  readonly batchSize?: number;
  readonly maxBatches?: number;
}

/**
 * Assigns Libris IDs to legacy `user_profiles` rows where `libris_id` IS NULL.
 *
 * Uses ascending id cursor pagination so a persistent failure on one row cannot
 * stall the job in an infinite loop over the same batch.
 *
 * **Do not run without explicit project-owner approval.**
 */
@Injectable()
export class LibrisIdBackfillService {
  private readonly logger = new Logger(LibrisIdBackfillService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
  ) {}

  async runBackfill(
    options: RunLibrisIdBackfillOptions = {},
  ): Promise<LibrisIdBackfillSummary> {
    const batchSize =
      options.batchSize ?? DEFAULT_LIBRIS_ID_BACKFILL_BATCH_SIZE;
    let scanned = 0;
    let assigned = 0;
    let skipped = 0;
    let errors = 0;
    let batches = 0;
    let afterId: string | undefined;

    while (options.maxBatches === undefined || batches < options.maxBatches) {
      const rows = await this.prisma.userProfile.findMany({
        where: {
          librisId: null,
          ...(afterId !== undefined ? { id: { gt: afterId } } : {}),
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: batchSize,
      });

      if (rows.length === 0) {
        break;
      }

      batches += 1;
      afterId = rows[rows.length - 1]!.id;

      for (const row of rows) {
        scanned += 1;
        try {
          const before = await this.prisma.userProfile.findUnique({
            where: { id: row.id },
            select: { librisId: true },
          });
          if (before?.librisId !== null && before?.librisId !== undefined) {
            skipped += 1;
            continue;
          }

          await this.profiles.ensureProfile(row.id);
          assigned += 1;
        } catch (error) {
          errors += 1;
          this.logger.error(
            `Backfill failed for userId=${row.id} (${error instanceof Error ? error.name : 'unknown'})`,
          );
        }
      }

      this.logger.log(
        `Libris ID backfill progress scanned=${scanned} assigned=${assigned} skipped=${skipped} errors=${errors}`,
      );
    }

    return { scanned, assigned, skipped, errors };
  }
}
