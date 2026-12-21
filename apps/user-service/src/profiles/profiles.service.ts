import {
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import {
  type ProfileMutableField,
  toUserProfileUpdatedOutboxEvent,
} from './events/user-profile-updated.event.js';
import { preferredGenresEqual } from './genres.js';
import { BlockProjectionService } from '../blocks/block-projection.service.js';
import { parseLibrisIdInput } from './libris-id.js';
import { LibrisIdAllocator } from './libris-id.allocator.js';
import type { SearchProfilesQuery } from './dto/search-profiles.dto.js';

/** A stored profile after Libris ID assignment (application layer). */
export interface ProfileRecord {
  id: string;
  librisId: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  preferredGenres: string[];
  createdAt: Date;
  updatedAt: Date;
}

interface StoredProfileRow {
  id: string;
  librisId: string | null;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  preferredGenres: string[];
  profileVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

interface ProfileDiff {
  readonly changedFields: ProfileMutableField[];
  readonly data: {
    displayName?: string;
    bio?: string | null;
    avatarUrl?: string | null;
    preferredGenres?: string[];
  };
}

const PROFILE_SELECT = {
  id: true,
  librisId: true,
  displayName: true,
  bio: true,
  avatarUrl: true,
  preferredGenres: true,
  createdAt: true,
  updatedAt: true,
} as const;

const VERSIONED_PROFILE_SELECT = {
  ...PROFILE_SELECT,
  profileVersion: true,
} as const;

const EMPTY_PROFILE_FIELDS: Pick<ProfileRecord, ProfileMutableField> = {
  displayName: null,
  bio: null,
  avatarUrl: null,
  preferredGenres: [],
};

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

export const isLibrisIdUniqueViolation = (error: unknown): boolean => {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }
  if (error.code !== 'P2002') {
    return false;
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.some(
      (field) => field === 'libris_id' || field === 'librisId',
    );
  }
  return false;
};

function escapeLikePrefix(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function toProfileRecord(row: StoredProfileRow): ProfileRecord {
  if (row.librisId === null) {
    throw new InternalServerErrorException('Profile is missing a Libris ID');
  }
  return {
    id: row.id,
    librisId: row.librisId,
    displayName: row.displayName,
    bio: row.bio,
    avatarUrl: row.avatarUrl,
    preferredGenres: [...row.preferredGenres],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function diffProfileFields(
  baseline: Pick<ProfileRecord, ProfileMutableField>,
  changes: UpdateProfileDto,
): ProfileDiff {
  const changedFields: ProfileMutableField[] = [];
  const data: {
    displayName?: string;
    bio?: string | null;
    avatarUrl?: string | null;
    preferredGenres?: string[];
  } = {};

  if (
    changes.displayName !== undefined &&
    changes.displayName !== baseline.displayName
  ) {
    changedFields.push('displayName');
    data.displayName = changes.displayName;
  }

  if (changes.bio !== undefined && changes.bio !== baseline.bio) {
    changedFields.push('bio');
    data.bio = changes.bio;
  }

  if (
    changes.avatarUrl !== undefined &&
    changes.avatarUrl !== baseline.avatarUrl
  ) {
    changedFields.push('avatarUrl');
    data.avatarUrl = changes.avatarUrl;
  }

  if (
    changes.preferredGenres !== undefined &&
    !preferredGenresEqual(changes.preferredGenres, baseline.preferredGenres)
  ) {
    changedFields.push('preferredGenres');
    data.preferredGenres = [...changes.preferredGenres];
  }

  return { changedFields, data };
}

/**
 * Profile persistence. Every operation is keyed by the user ID passed in,
 * which callers must take from the verified access token, never from the
 * request. A profile row is created lazily when needed; registration events
 * provision profiles via {@link ensureProfile}.
 */
@Injectable()
export class ProfilesService {
  private readonly logger = new Logger(ProfilesService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OutboxWriterService)
    private readonly outbox: OutboxWriterService,
    @Inject(LibrisIdAllocator)
    private readonly librisIds: LibrisIdAllocator,
    @Inject(BlockProjectionService)
    private readonly blocks: BlockProjectionService,
  ) {}

  async getById(userId: string): Promise<ProfileRecord> {
    return this.getPublicById(userId, userId);
  }

  async getPublicById(
    viewerId: string,
    userId: string,
  ): Promise<ProfileRecord> {
    if (await this.blocks.isHiddenPair(viewerId, userId)) {
      throw new NotFoundException('Profile not found');
    }
    try {
      const row = await this.prisma.userProfile.findUnique({
        where: { id: userId },
        select: VERSIONED_PROFILE_SELECT,
      });
      if (row === null) {
        throw new NotFoundException('Profile not found');
      }
      const ensured = await this.ensureLibrisIdOnReadIfMissing(row);
      return toProfileRecord(ensured);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.fail('Loading the profile failed', error);
    }
  }

  async getByLibrisIdSuffix(suffix: string): Promise<ProfileRecord> {
    return this.getPublicByLibrisIdSuffix(suffix, suffix);
  }

  async getPublicByLibrisIdSuffix(
    viewerId: string,
    suffix: string,
  ): Promise<ProfileRecord> {
    try {
      const row = await this.prisma.userProfile.findUnique({
        where: { librisId: suffix },
        select: VERSIONED_PROFILE_SELECT,
      });
      if (row === null) {
        throw new NotFoundException('Profile not found');
      }
      const ensured = await this.ensureLibrisIdOnReadIfMissing(row);
      const record = toProfileRecord(ensured);
      if (await this.blocks.isHiddenPair(viewerId, record.id)) {
        throw new NotFoundException('Profile not found');
      }
      return record;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.fail('Loading the profile failed', error);
    }
  }

  async getManyByIds(ids: readonly string[]): Promise<ProfileRecord[]> {
    return this.getManyByIdsForViewer('', ids);
  }

  async getManyByIdsForViewer(
    viewerId: string,
    ids: readonly string[],
  ): Promise<ProfileRecord[]> {
    if (ids.length === 0) {
      return [];
    }
    try {
      const hidden =
        viewerId.length === 0
          ? new Set<string>()
          : await this.blocks.hiddenIdsAmong(viewerId, ids);
      const visibleIds = ids.filter((id) => !hidden.has(id));
      const rows = await this.prisma.userProfile.findMany({
        where: { id: { in: [...visibleIds] } },
        select: VERSIONED_PROFILE_SELECT,
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      const ordered = ids
        .filter((id) => byId.has(id))
        .map((id) => byId.get(id)!);
      const ensured: ProfileRecord[] = [];
      for (const row of ordered) {
        const withId = await this.ensureLibrisIdOnReadIfMissing(row);
        ensured.push(toProfileRecord(withId));
      }
      return ensured;
    } catch (error) {
      this.fail('Loading the profile failed', error);
    }
  }

  async searchPublic(
    viewerId: string,
    query: SearchProfilesQuery,
  ): Promise<{
    items: ProfileRecord[];
    total: number;
    limit: number;
    offset: number;
  }> {
    try {
      const hidden = await this.blocks.hiddenPeerIds(viewerId);
      const excluded = [viewerId, ...hidden];
      const librisSuffix = parseLibrisIdInput(query.q);

      if (librisSuffix !== null) {
        const row = await this.prisma.userProfile.findUnique({
          where: { librisId: librisSuffix },
          select: VERSIONED_PROFILE_SELECT,
        });
        if (
          row === null ||
          excluded.includes(row.id)
        ) {
          return {
            items: [],
            total: 0,
            limit: query.limit,
            offset: query.offset,
          };
        }
        const ensured = await this.ensureLibrisIdOnReadIfMissing(row);
        return {
          items: [toProfileRecord(ensured)],
          total: 1,
          limit: query.limit,
          offset: query.offset,
        };
      }

      const likePrefix = `${escapeLikePrefix(query.q)}%`;
      const excludedIds = Prisma.join(
        excluded.map((id) => Prisma.sql`${id}::uuid`),
      );
      const countRows = await this.prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*)::bigint AS count
        FROM "user_profiles"
        WHERE "id" NOT IN (${excludedIds})
          AND "display_name" IS NOT NULL
          AND lower("display_name") LIKE lower(${likePrefix}) ESCAPE '\\'
      `;
      const rows = await this.prisma.$queryRaw<StoredProfileRow[]>`
        SELECT
          "id",
          "libris_id" AS "librisId",
          "display_name" AS "displayName",
          "bio",
          "avatar_url" AS "avatarUrl",
          "preferred_genres" AS "preferredGenres",
          "profile_version" AS "profileVersion",
          "created_at" AS "createdAt",
          "updated_at" AS "updatedAt"
        FROM "user_profiles"
        WHERE "id" NOT IN (${excludedIds})
          AND "display_name" IS NOT NULL
          AND lower("display_name") LIKE lower(${likePrefix}) ESCAPE '\\'
        ORDER BY "display_name" ASC, "id" ASC
        OFFSET ${query.offset}::integer
        LIMIT ${query.limit}::integer
      `;

      const items: ProfileRecord[] = [];
      for (const row of rows) {
        const ensured = await this.ensureLibrisIdOnReadIfMissing(row);
        items.push(toProfileRecord(ensured));
      }
      return {
        items,
        total: Number(countRows[0]?.count ?? 0),
        limit: query.limit,
        offset: query.offset,
      };
    } catch (error) {
      this.fail('Searching profiles failed', error);
    }
  }

  async getOrCreate(userId: string): Promise<ProfileRecord> {
    try {
      const existing = await this.prisma.userProfile.findUnique({
        where: { id: userId },
        select: VERSIONED_PROFILE_SELECT,
      });
      if (existing !== null) {
        const ensured = await this.ensureLibrisIdOnReadIfMissing(existing);
        return toProfileRecord(ensured);
      }

      return await this.librisIds.allocateForInsert(
        async (librisId) => {
          try {
            const created = await this.prisma.userProfile.create({
              data: { id: userId, librisId },
              select: PROFILE_SELECT,
            });
            return toProfileRecord({ ...created, profileVersion: 0 });
          } catch (error) {
            if (isUniqueConstraintViolation(error) && !isLibrisIdUniqueViolation(error)) {
              const row = await this.prisma.userProfile.findUniqueOrThrow({
                where: { id: userId },
                select: VERSIONED_PROFILE_SELECT,
              });
              const ensured = await this.ensureLibrisIdOnReadIfMissing(row);
              return toProfileRecord(ensured);
            }
            throw error;
          }
        },
        isLibrisIdUniqueViolation,
      );
    } catch (error) {
      this.fail('Loading the profile failed', error);
    }
  }

  /**
   * Creates an empty profile with a Libris ID when missing; never changes an
   * existing Libris ID or other profile data.
   */
  async ensureProfile(userId: string): Promise<ProfileRecord> {
    try {
      return await this.prisma.$transaction((tx) =>
        this.ensureProfileWithinTransaction(tx, userId),
      );
    } catch (error) {
      this.fail('Ensuring the profile failed', error);
    }
  }

  async ensureProfileWithinTransaction(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<ProfileRecord> {
    let locked = await this.lockProfileById(tx, userId);
    if (locked === null) {
      const inserted = await this.insertEmptyProfile(tx, userId);
      if (inserted !== null) {
        return toProfileRecord(inserted);
      }
      locked = await this.lockProfileById(tx, userId);
      if (locked === null) {
        throw new Error('Concurrent profile creation row missing');
      }
    }

    if (locked.librisId === null) {
      locked = await this.assignLibrisIdWithinTransaction(tx, locked);
    }

    return toProfileRecord(locked);
  }

  async update(
    userId: string,
    changes: UpdateProfileDto,
  ): Promise<ProfileRecord> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await this.lockProfileById(tx, userId);
        if (existing !== null) {
          const withId =
            existing.librisId === null
              ? await this.assignLibrisIdWithinTransaction(tx, existing)
              : existing;
          return await this.updateLockedProfile(tx, withId, changes);
        }

        const created = await this.insertInitialProfile(tx, userId, changes);
        if (created !== null) {
          return created;
        }

        const locked = await this.lockProfileById(tx, userId);
        if (locked === null) {
          throw new Error('Concurrent profile creation row missing');
        }
        const withId =
          locked.librisId === null
            ? await this.assignLibrisIdWithinTransaction(tx, locked)
            : locked;
        return await this.updateLockedProfile(tx, withId, changes);
      });
    } catch (error) {
      this.fail('Updating the profile failed', error);
    }
  }

  /**
   * Lazily assigns a Libris ID when a read finds `libris_id` NULL.
   *
   * Skips locking when the in-memory row already has an ID. Otherwise opens a
   * transaction, takes `FOR UPDATE`, re-reads, and assigns only if still NULL
   * so concurrent readers cannot overwrite each other.
   */
  private async ensureLibrisIdOnReadIfMissing(
    row: StoredProfileRow,
  ): Promise<StoredProfileRow> {
    if (row.librisId !== null) {
      return row;
    }

    return await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockProfileById(tx, row.id);
      if (locked === null) {
        throw new NotFoundException('Profile not found');
      }
      if (locked.librisId !== null) {
        return locked;
      }
      return await this.assignLibrisIdWithinTransaction(tx, locked);
    });
  }

  /**
   * Assigns a Libris ID under an existing row lock. Callers must already hold
   * `FOR UPDATE` on the profile. Uses a conditional update so a concurrent
   * assignment that committed before this lock was taken is preserved, and
   * leaves `updated_at` unchanged (assignment is not a profile edit).
   */
  private async assignLibrisIdWithinTransaction(
    tx: Prisma.TransactionClient,
    row: StoredProfileRow,
  ): Promise<StoredProfileRow> {
    if (row.librisId !== null) {
      return row;
    }

    return await this.librisIds.allocateForInsert(
      async (librisId) => {
        const updated = await tx.$queryRaw<StoredProfileRow[]>`
          UPDATE "user_profiles"
          SET "libris_id" = ${librisId}
          WHERE "id" = ${row.id}::uuid
            AND "libris_id" IS NULL
          RETURNING
            "id",
            "libris_id" AS "librisId",
            "display_name" AS "displayName",
            "bio",
            "avatar_url" AS "avatarUrl",
            "preferred_genres" AS "preferredGenres",
            "profile_version" AS "profileVersion",
            "created_at" AS "createdAt",
            "updated_at" AS "updatedAt"
        `;

        if (updated[0] !== undefined) {
          return updated[0];
        }

        // Another transaction assigned while we waited for the lock, or the
        // conditional update lost a race. Re-read under the same lock.
        const current = await this.lockProfileById(tx, row.id);
        if (current === null) {
          throw new NotFoundException('Profile not found');
        }
        if (current.librisId === null) {
          throw new InternalServerErrorException(
            'Profile Libris ID assignment failed',
          );
        }
        return current;
      },
      isLibrisIdUniqueViolation,
    );
  }

  private async lockProfileById(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<StoredProfileRow | null> {
    const rows = await tx.$queryRaw<StoredProfileRow[]>`
      SELECT
        "id",
        "libris_id" AS "librisId",
        "display_name" AS "displayName",
        "bio",
        "avatar_url" AS "avatarUrl",
        "preferred_genres" AS "preferredGenres",
        "profile_version" AS "profileVersion",
        "created_at" AS "createdAt",
        "updated_at" AS "updatedAt"
      FROM "user_profiles"
      WHERE "id" = ${userId}::uuid
      FOR UPDATE
    `;
    return rows[0] ?? null;
  }

  private async insertEmptyProfile(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<StoredProfileRow | null> {
    return await this.librisIds.allocateForInsert(
      async (librisId) => {
        const now = new Date();
        const inserted = await tx.$queryRaw<StoredProfileRow[]>`
          INSERT INTO "user_profiles" (
            "id",
            "libris_id",
            "display_name",
            "bio",
            "avatar_url",
            "preferred_genres",
            "profile_version",
            "created_at",
            "updated_at"
          )
          VALUES (
            ${userId}::uuid,
            ${librisId},
            NULL,
            NULL,
            NULL,
            ARRAY[]::text[],
            0::integer,
            ${now}::timestamptz,
            ${now}::timestamptz
          )
          ON CONFLICT ("id") DO NOTHING
          RETURNING
            "id",
            "libris_id" AS "librisId",
            "display_name" AS "displayName",
            "bio",
            "avatar_url" AS "avatarUrl",
            "preferred_genres" AS "preferredGenres",
            "profile_version" AS "profileVersion",
            "created_at" AS "createdAt",
            "updated_at" AS "updatedAt"
        `;
        return inserted[0] ?? null;
      },
      isLibrisIdUniqueViolation,
    );
  }

  private async insertInitialProfile(
    tx: Prisma.TransactionClient,
    userId: string,
    changes: UpdateProfileDto,
  ): Promise<ProfileRecord | null> {
    const { changedFields } = diffProfileFields(EMPTY_PROFILE_FIELDS, changes);
    const hasMeaningfulChanges = changedFields.length > 0;
    const initialVersion = hasMeaningfulChanges ? 1 : 0;
    const displayName = changes.displayName ?? null;
    const bio = changes.bio ?? null;
    const avatarUrl = changes.avatarUrl ?? null;
    const preferredGenres = changes.preferredGenres ?? [];
    const now = new Date();

    const created = await this.librisIds.allocateForInsert(
      async (librisId) => {
        const inserted = await tx.$queryRaw<StoredProfileRow[]>`
          INSERT INTO "user_profiles" (
            "id",
            "libris_id",
            "display_name",
            "bio",
            "avatar_url",
            "preferred_genres",
            "profile_version",
            "created_at",
            "updated_at"
          )
          VALUES (
            ${userId}::uuid,
            ${librisId},
            ${displayName},
            ${bio},
            ${avatarUrl},
            ${preferredGenres}::text[],
            ${initialVersion}::integer,
            ${now}::timestamptz,
            ${now}::timestamptz
          )
          ON CONFLICT ("id") DO NOTHING
          RETURNING
            "id",
            "libris_id" AS "librisId",
            "display_name" AS "displayName",
            "bio",
            "avatar_url" AS "avatarUrl",
            "preferred_genres" AS "preferredGenres",
            "profile_version" AS "profileVersion",
            "created_at" AS "createdAt",
            "updated_at" AS "updatedAt"
        `;
        return inserted[0] ?? null;
      },
      isLibrisIdUniqueViolation,
    );

    if (!created) {
      return null;
    }

    if (hasMeaningfulChanges) {
      await this.outbox.enqueue(
        tx,
        toUserProfileUpdatedOutboxEvent({
          userId: created.id,
          profileVersion: created.profileVersion,
          changedFields,
          created: true,
          profile: created,
        }),
      );
    }

    return toProfileRecord(created);
  }

  private async updateLockedProfile(
    tx: Prisma.TransactionClient,
    existing: StoredProfileRow,
    changes: UpdateProfileDto,
  ): Promise<ProfileRecord> {
    const { changedFields, data } = diffProfileFields(existing, changes);
    if (changedFields.length === 0) {
      return toProfileRecord(existing);
    }

    const updated = await tx.userProfile.update({
      where: { id: existing.id },
      data: {
        ...data,
        profileVersion: existing.profileVersion + 1,
      },
      select: VERSIONED_PROFILE_SELECT,
    });

    await this.outbox.enqueue(
      tx,
      toUserProfileUpdatedOutboxEvent({
        userId: updated.id,
        profileVersion: updated.profileVersion,
        changedFields,
        created: false,
        profile: updated,
      }),
    );

    return toProfileRecord(updated);
  }

  private fail(message: string, error: unknown): never {
    this.logger.error(
      `${message} (${error instanceof Error ? error.name : 'unknown error'})`,
    );
    throw new InternalServerErrorException(message);
  }
}