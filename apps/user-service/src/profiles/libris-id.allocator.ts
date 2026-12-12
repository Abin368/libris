import { Inject, Injectable } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  generateLibrisIdSuffix,
  LibrisIdCollisionExhaustedError,
  LIBRIS_ID_MAX_GENERATION_ATTEMPTS,
} from './libris-id.js';

type DbClient = Prisma.TransactionClient | PrismaService;

/**
 * Allocates unique Libris ID suffixes with bounded collision retries.
 * Uniqueness is enforced by the database unique index — never reuse an ID.
 */
@Injectable()
export class LibrisIdAllocator {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /**
   * Returns a suffix that is not currently present in `user_profiles`.
   * Callers must still handle a last-moment unique violation on insert
   * (concurrent allocation of the same unused suffix is extremely unlikely
   * but possible); use {@link allocateForInsert} inside a write loop for that.
   */
  async allocateUnusedSuffix(
    db: DbClient = this.prisma,
  ): Promise<string> {
    for (
      let attempt = 1;
      attempt <= LIBRIS_ID_MAX_GENERATION_ATTEMPTS;
      attempt += 1
    ) {
      const suffix = generateLibrisIdSuffix();
      const existing = await db.userProfile.findUnique({
        where: { librisId: suffix },
        select: { id: true },
      });
      if (existing === null) {
        return suffix;
      }
    }
    throw new LibrisIdCollisionExhaustedError();
  }

  /**
   * Runs `insert` with a freshly allocated suffix, retrying on unique
   * violations that target `libris_id` until attempts are exhausted.
   */
  async allocateForInsert<T>(
    insert: (librisId: string) => Promise<T>,
    isLibrisIdConflict: (error: unknown) => boolean,
  ): Promise<T> {
    let lastError: unknown;
    for (
      let attempt = 1;
      attempt <= LIBRIS_ID_MAX_GENERATION_ATTEMPTS;
      attempt += 1
    ) {
      const librisId = await this.allocateUnusedSuffix();
      try {
        return await insert(librisId);
      } catch (error) {
        if (!isLibrisIdConflict(error)) {
          throw error;
        }
        lastError = error;
      }
    }
    throw lastError instanceof LibrisIdCollisionExhaustedError
      ? lastError
      : new LibrisIdCollisionExhaustedError();
  }
}
