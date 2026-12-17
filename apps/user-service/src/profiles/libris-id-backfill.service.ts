import { Inject, Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import {
  MAX_BACKFILL_BATCH_SIZE,
  MIN_BACKFILL_BATCH_SIZE,
} from './backfill-cli-args.js';
import { ProfilesService } from './profiles.service.js';

export const DEFAULT_LIBRIS_ID_BACKFILL_BATCH_SIZE = 100;

export interface LibrisIdBackfillSummary {
  readonly scanned: number;
  readonly assigned: number;
  readonly skipped: number;
  readonly errors: number;
  readonly dryRun: boolean;
  readonly failedUserIds: readonly string[];
}

export interface RunLibrisIdBackfillOptions {
  readonly batchSize?: number;
  readonly maxBatches?: number;
  /** When true, count rows that would be assigned without writing. */
  readonly dryRun?: boolean;
}

/**
 * Stage 2 made `user_profiles.libris_id` NOT NULL, so a stored profile cannot
 * be missing a Libris ID. Prisma no longer accepts a nullable Libris ID
 * filter on this required field.
 *
 * An empty id list is the Prisma-valid candidate predicate: it matches no
 * rows, so the operator CLI cannot scan or rewrite profiles that already have
 * IDs. The service remains available for dry-run / `--confirm` recovery drills
 * and tests; live assignment now happens when a profile is created.
 */
export const MISSING_LIBRIS_ID_PROFILE_FILTER = {
  id: { in: [] as string[] },
} as const;

/**
 * Operator backfill for profiles that still require a Libris ID.
 *
 * After Stage 2 the candidate set is empty. Cursor pagination, batch limits,
 * dry-run, and existing-ID protection are retained so a confirmed run stays
 * safe if a candidate is ever presented (for example in tests).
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
    const batchSize = this.resolveBatchSize(options.batchSize);
    const dryRun = options.dryRun === true;
    let scanned = 0;
    let assigned = 0;
    let skipped = 0;
    let errors = 0;
    let batches = 0;
    let afterId: string | undefined;
    const failedUserIds: string[] = [];

    while (options.maxBatches === undefined || batches < options.maxBatches) {
      const rows = await this.prisma.userProfile.findMany({
        where: {
          AND: [
            MISSING_LIBRIS_ID_PROFILE_FILTER,
            ...(afterId !== undefined ? [{ id: { gt: afterId } }] : []),
          ],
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

          if (dryRun) {
            assigned += 1;
            continue;
          }

          await this.profiles.ensureProfile(row.id);
          assigned += 1;
        } catch (error) {
          errors += 1;
          failedUserIds.push(row.id);
          this.logger.error(
            `Backfill failed for userId=${row.id} (${error instanceof Error ? error.name : 'unknown'})`,
          );
        }
      }

      this.logger.log(
        `Libris ID backfill progress scanned=${scanned} assigned=${assigned} skipped=${skipped} errors=${errors} dryRun=${dryRun}`,
      );
    }

    return {
      scanned,
      assigned,
      skipped,
      errors,
      dryRun,
      failedUserIds,
    };
  }

  private resolveBatchSize(batchSize: number | undefined): number {
    const resolved = batchSize ?? DEFAULT_LIBRIS_ID_BACKFILL_BATCH_SIZE;
    if (
      !Number.isInteger(resolved) ||
      resolved < MIN_BACKFILL_BATCH_SIZE ||
      resolved > MAX_BACKFILL_BATCH_SIZE
    ) {
      throw new RangeError(
        `batchSize must be an integer from ${MIN_BACKFILL_BATCH_SIZE} to ${MAX_BACKFILL_BATCH_SIZE}`,
      );
    }
    return resolved;
  }
}
