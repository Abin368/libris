import {
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { UserProfileUpdatedV1Payload } from './events/user-profile-updated.event.js';
import type { LibrisIdAllocator } from './libris-id.allocator.js';
import { ProfilesService } from './profiles.service.js';

const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const OTHER_USER_ID = '0192f5a0-0000-7000-8000-000000000002';
const TEST_LIBRIS_SUFFIX = '01234567';

function createMockAllocator(): LibrisIdAllocator {
  return {
    allocateUnusedSuffix: vi.fn().mockResolvedValue(TEST_LIBRIS_SUFFIX),
    allocateForInsert: vi.fn(
      async <T>(insert: (librisId: string) => Promise<T>) =>
        insert(TEST_LIBRIS_SUFFIX),
    ),
  } as unknown as LibrisIdAllocator;
}

interface StoredRow {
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

interface StoredOutboxRow {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  eventVersion: number;
  payload: UserProfileUpdatedV1Payload;
  createdAt: Date;
  nextRetryAt: Date;
}

interface FindUniqueArgs {
  where: { id: string };
  select: Record<string, true>;
}

interface CreateArgs {
  data: Partial<StoredRow> & { id: string };
  select: Record<string, true>;
}

interface UpdateArgs {
  where: { id: string };
  data: Partial<StoredRow>;
  select: Record<string, true>;
}

interface OutboxCreateArgs {
  data: StoredOutboxRow;
  select: { id: true };
}

function projectSelected<T extends object>(
  row: T,
  select: Record<string, true>,
): Partial<T> {
  const projected: Record<string, unknown> = {};
  for (const key of Object.keys(select)) {
    if (select[key]) {
      projected[key] = (row as Record<string, unknown>)[key];
    }
  }
  return projected as Partial<T>;
}

/**
 * In-memory stand-in for Prisma that models:
 * - `userProfile.findUnique` / `create` (used by `getOrCreate`)
 * - Interactive `$transaction` with rollback on thrown errors
 * - Per-row locking for `SELECT ... FOR UPDATE` and `INSERT ... ON CONFLICT ("id") DO NOTHING`
 * - `tx.userProfile.update` and `tx.outboxEvent.create`
 */
function createFakePrisma(
  initial: StoredRow[] = [],
  options: {
    failUpdate?: Error;
    failOutboxCreate?: Error;
  } = {},
) {
  const rows = new Map<string, StoredRow>(
    initial.map((row) => [row.id, { ...row }]),
  );
  const outboxRows: StoredOutboxRow[] = [];
  const rowLocks = new Map<string, Promise<void>>();
  let tick = 0;

  const nextTimestamp = () =>
    new Date(Date.UTC(2026, 10, 30, 10, 0, 0, ++tick * 10));

  const findUnique = vi.fn(async (args: FindUniqueArgs) => {
    await Promise.resolve();
    const row = rows.get(args.where.id);
    if (!row) {
      return null;
    }
    return projectSelected(row, args.select);
  });

  const create = vi.fn(async (args: CreateArgs) => {
    await Promise.resolve();
    const id = args.data.id;
    while (rowLocks.has(id)) {
      await rowLocks.get(id);
    }
    if (rows.has(id)) {
      throw new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        { code: 'P2002', clientVersion: '7.10.1', meta: { target: ['id'] } },
      );
    }
    const now = nextTimestamp();
    const created: StoredRow = {
      displayName: null,
      bio: null,
      avatarUrl: null,
      preferredGenres: [],
      profileVersion: 0,
      librisId: TEST_LIBRIS_SUFFIX,
      createdAt: now,
      updatedAt: now,
      ...args.data,
    };
    rows.set(id, created);
    return projectSelected(created, args.select);
  });

  const findUniqueOrThrow = vi.fn(async (args: FindUniqueArgs) => {
    const row = await findUnique(args);
    if (!row) {
      throw new Error('Not found');
    }
    return row;
  });

  const txUpdate = vi.fn();
  const txOutboxCreate = vi.fn();
  const txQueryRaw = vi.fn();

  const $transaction = vi.fn(
    async <T>(callback: (tx: unknown) => Promise<T>): Promise<T> => {
      const stagedRows = new Map<string, StoredRow>();
      const stagedOutbox: StoredOutboxRow[] = [];
      const heldIds = new Set<string>();
      let releaseLocks!: () => void;
      const lockBarrier = new Promise<void>((resolve) => {
        releaseLocks = resolve;
      });

      const readCurrent = (id: string): StoredRow | undefined =>
        stagedRows.get(id) ?? rows.get(id);

      const acquireLockIfUnlocked = async (id: string) => {
        while (!heldIds.has(id) && rowLocks.has(id)) {
          await rowLocks.get(id);
        }
        if (!heldIds.has(id)) {
          heldIds.add(id);
          rowLocks.set(id, lockBarrier);
        }
      };

      const tx = {
        $queryRaw: async (
          strings: TemplateStringsArray,
          ...values: unknown[]
        ) => {
          const sql = strings.join('?');
          txQueryRaw(sql, values);
          await Promise.resolve();

          if (/SELECT[\s\S]*FROM "user_profiles"[\s\S]*FOR UPDATE/.test(sql)) {
            const id = values[0] as string;
            while (!heldIds.has(id) && rowLocks.has(id)) {
              await rowLocks.get(id);
            }
            const current = readCurrent(id);
            if (!current) {
              return [];
            }
            if (!heldIds.has(id)) {
              heldIds.add(id);
              rowLocks.set(id, lockBarrier);
            }
            return [{ ...current }];
          }

          if (
            /INSERT INTO "user_profiles"[\s\S]*ON CONFLICT \("id"\) DO NOTHING/.test(
              sql,
            )
          ) {
            if (options.failUpdate) {
              throw options.failUpdate;
            }
            const id = values[0] as string;
            await acquireLockIfUnlocked(id);
            if (readCurrent(id)) {
              return [];
            }
            const created: StoredRow = {
              id,
              librisId: values[1] as string,
              displayName: (values[2] as string | null) ?? null,
              bio: (values[3] as string | null) ?? null,
              avatarUrl: (values[4] as string | null) ?? null,
              preferredGenres: (values[5] as string[]) ?? [],
              profileVersion: values[6] as number,
              createdAt: values[7] as Date,
              updatedAt: values[8] as Date,
            };
            stagedRows.set(id, created);
            return [{ ...created }];
          }

          if (
            /UPDATE "user_profiles"[\s\S]*SET "libris_id"[\s\S]*AND "libris_id" IS NULL/.test(
              sql,
            )
          ) {
            if (options.failUpdate) {
              throw options.failUpdate;
            }
            const librisId = values[0] as string;
            const id = values[1] as string;
            await acquireLockIfUnlocked(id);
            const current = readCurrent(id);
            if (!current || current.librisId !== null) {
              return [];
            }
            for (const row of [...rows.values(), ...stagedRows.values()]) {
              if (row.id !== id && row.librisId === librisId) {
                throw new Prisma.PrismaClientKnownRequestError(
                  'Unique constraint failed',
                  {
                    code: 'P2002',
                    clientVersion: '7.10.1',
                    meta: { target: ['libris_id'] },
                  },
                );
              }
            }
            const updated: StoredRow = {
              ...current,
              librisId,
            };
            stagedRows.set(id, updated);
            return [{ ...updated }];
          }

          throw new Error(`Unexpected raw SQL in test: ${sql}`);
        },
        userProfile: {
          update: async (args: UpdateArgs) => {
            txUpdate(args);
            await Promise.resolve();
            if (options.failUpdate) {
              throw options.failUpdate;
            }
            const current = readCurrent(args.where.id);
            if (!current) {
              throw new Error('Record to update not found');
            }
            const updated: StoredRow = {
              ...current,
              ...args.data,
              updatedAt: nextTimestamp(),
            };
            stagedRows.set(updated.id, updated);
            return projectSelected(updated, args.select);
          },
        },
        outboxEvent: {
          create: async (args: OutboxCreateArgs) => {
            txOutboxCreate(args);
            await Promise.resolve();
            if (options.failOutboxCreate) {
              throw options.failOutboxCreate;
            }
            stagedOutbox.push({
              ...args.data,
              payload: structuredClone(args.data.payload),
            });
            return { id: args.data.id };
          },
        },
      };

      try {
        const result = await callback(tx);
        for (const [id, row] of stagedRows) {
          rows.set(id, row);
        }
        outboxRows.push(...stagedOutbox);
        return result;
      } finally {
        for (const id of heldIds) {
          rowLocks.delete(id);
        }
        releaseLocks();
      }
    },
  );

  const prisma = {
    userProfile: { findUnique, create, findUniqueOrThrow },
    $transaction,
  } as unknown as PrismaService;

  const createService = () =>
    new ProfilesService(
      prisma,
      new OutboxWriterService(),
      createMockAllocator(),
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

  return {
    rows,
    outboxRows,
    findUnique,
    create,
    $transaction,
    txUpdate,
    txOutboxCreate,
    txQueryRaw,
    prisma,
    createService,
  };
}

const existingRow = (overrides: Partial<StoredRow> = {}): StoredRow => ({
  id: USER_ID,
  librisId: TEST_LIBRIS_SUFFIX,
  displayName: 'Reader',
  bio: 'Hello',
  avatarUrl: 'https://example.com/a.png',
  preferredGenres: [],
  profileVersion: 1,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

describe('ProfilesService', () => {
  describe('getById', () => {
    it('returns an existing profile', async () => {
      const row = existingRow();
      const findUnique = vi.fn().mockResolvedValue({
        ...row,
      });
      const service = new ProfilesService(
        { userProfile: { findUnique } } as unknown as PrismaService,
        new OutboxWriterService(),
        createMockAllocator(),
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
      );

      const profile = await service.getById(USER_ID);

      expect(profile).toEqual({
        id: row.id,
        librisId: TEST_LIBRIS_SUFFIX,
        displayName: row.displayName,
        bio: row.bio,
        avatarUrl: row.avatarUrl,
        preferredGenres: row.preferredGenres,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
      expect(findUnique).toHaveBeenCalledExactlyOnceWith({
        where: { id: USER_ID },
        select: expect.objectContaining({ librisId: true, profileVersion: true }),
      });
    });

    it('hides a blocked pair with 404', async () => {
      const findUnique = vi.fn();
      const service = new ProfilesService(
        { userProfile: { findUnique } } as unknown as PrismaService,
        new OutboxWriterService(),
        createMockAllocator(),
        {
          isHiddenPair: async () => true,
          hiddenIdsAmong: async () => new Set(),
          hiddenPeerIds: async () => [],
        } as never,
      );

      await expect(
        service.getPublicById(USER_ID, OTHER_USER_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(findUnique).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when missing and does not upsert', async () => {
      const findUnique = vi.fn().mockResolvedValue(null);
      const create = vi.fn();
      const service = new ProfilesService(
        { userProfile: { findUnique, create } } as unknown as PrismaService,
        new OutboxWriterService(),
        createMockAllocator(),
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
      );

      await expect(service.getById(USER_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(create).not.toHaveBeenCalled();
    });
  });

  describe('searchPublic', () => {
    const other = existingRow({
      id: OTHER_USER_ID,
      displayName: 'Reader Two',
      preferredGenres: ['fantasy'],
    });

    it('looks up an exact Libris ID and excludes self and blocked users', async () => {
      const findUnique = vi.fn().mockResolvedValue({ ...other });
      const service = new ProfilesService(
        { userProfile: { findUnique } } as unknown as PrismaService,
        new OutboxWriterService(),
        createMockAllocator(),
        {
          isHiddenPair: async () => false,
          hiddenIdsAmong: async () => new Set(),
          hiddenPeerIds: async () => [],
        } as never,
      );

      const result = await service.searchPublic(USER_ID, {
        q: 'LB-01234567',
        limit: 20,
        offset: 0,
      });
      expect(findUnique).toHaveBeenCalledWith({
        where: { librisId: '01234567' },
        select: expect.objectContaining({ displayName: true }),
      });
      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.id).toBe(OTHER_USER_ID);
    });

    it('returns no Libris ID match when the target is the caller', async () => {
      const findUnique = vi.fn().mockResolvedValue({ ...existingRow() });
      const service = new ProfilesService(
        { userProfile: { findUnique } } as unknown as PrismaService,
        new OutboxWriterService(),
        createMockAllocator(),
        {
          isHiddenPair: async () => false,
          hiddenIdsAmong: async () => new Set(),
          hiddenPeerIds: async () => [],
        } as never,
      );

      const result = await service.searchPublic(USER_ID, {
        q: '01234567',
        limit: 20,
        offset: 0,
      });
      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
    });

    it('runs case-insensitive display-name prefix search', async () => {
      const $queryRaw = vi
        .fn()
        .mockResolvedValueOnce([{ count: 1n }])
        .mockResolvedValueOnce([{ ...other }]);
      const service = new ProfilesService(
        { $queryRaw } as unknown as PrismaService,
        new OutboxWriterService(),
        createMockAllocator(),
        {
          isHiddenPair: async () => false,
          hiddenIdsAmong: async () => new Set(),
          hiddenPeerIds: async () => [OTHER_USER_ID],
        } as never,
      );

      const result = await service.searchPublic(USER_ID, {
        q: 'Re',
        limit: 20,
        offset: 0,
      });
      expect($queryRaw).toHaveBeenCalledTimes(2);
      expect(result.items[0]?.displayName).toBe('Reader Two');
      expect(result.total).toBe(1);
    });
  });

  describe('getManyByIds', () => {
    it('returns only existing profiles in request order', async () => {
      const second = existingRow({ id: OTHER_USER_ID, displayName: 'Other' });
      const findMany = vi.fn().mockResolvedValue([{ ...second }]);
      const service = new ProfilesService(
        { userProfile: { findMany } } as unknown as PrismaService,
        new OutboxWriterService(),
        createMockAllocator(),
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
      );

      const missing = '0192f5a0-0000-7000-8000-000000000099';
      const profiles = await service.getManyByIds([missing, OTHER_USER_ID]);

      expect(profiles).toHaveLength(1);
      expect(profiles[0].id).toBe(OTHER_USER_ID);
      expect(findMany).toHaveBeenCalledWith({
        where: { id: { in: [missing, OTHER_USER_ID] } },
        select: expect.objectContaining({ librisId: true, profileVersion: true }),
      });
    });
  });

  describe('getOrCreate', () => {
    it('returns an existing profile unchanged and emits no outbox event', async () => {
      const row = existingRow();
      const { createService, create, outboxRows } = createFakePrisma([row]);

      const profile = await createService().getOrCreate(USER_ID);

      expect(profile).toEqual({
        id: row.id,
        librisId: TEST_LIBRIS_SUFFIX,
        displayName: row.displayName,
        bio: row.bio,
        avatarUrl: row.avatarUrl,
        preferredGenres: row.preferredGenres,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
      expect(create).not.toHaveBeenCalled();
      expect(outboxRows).toHaveLength(0);
    });

    it('creates an empty profile at version 0 without an outbox event when missing', async () => {
      const { createService, rows, outboxRows } = createFakePrisma();

      const profile = await createService().getOrCreate(USER_ID);

      expect(profile).toMatchObject({
        id: USER_ID,
        displayName: null,
        bio: null,
        avatarUrl: null,
        preferredGenres: [],
      });
      expect(profile).not.toHaveProperty('profileVersion');
      expect(profile.createdAt).toBeInstanceOf(Date);
      expect(profile.updatedAt).toBeInstanceOf(Date);
      expect(rows.get(USER_ID)?.profileVersion).toBe(0);
      expect(outboxRows).toHaveLength(0);
    });

    it('scopes the operation by the given user ID and selects explicit fields', async () => {
      const { createService, create } = createFakePrisma();

      await createService().getOrCreate(USER_ID);

      expect(create).toHaveBeenCalledWith({
        data: { id: USER_ID, librisId: TEST_LIBRIS_SUFFIX },
        select: expect.objectContaining({ librisId: true }),
      });
    });

    it('does not create duplicates or events for concurrent first GET requests', async () => {
      const { createService, rows, create, outboxRows } = createFakePrisma();
      const service = createService();

      const results = await Promise.all(
        Array.from({ length: 10 }, () => service.getOrCreate(USER_ID)),
      );

      expect(create.mock.calls.length).toBeGreaterThanOrEqual(1);
      expect(rows.size).toBe(1);
      expect(outboxRows).toHaveLength(0);
      for (const result of results) {
        expect(result.id).toBe(USER_ID);
        expect(result.createdAt).toEqual(results[0].createdAt);
      }
    });

    it('keeps different users in different profiles', async () => {
      const { createService, rows } = createFakePrisma();
      const service = createService();

      await Promise.all([
        service.getOrCreate(USER_ID),
        service.getOrCreate(OTHER_USER_ID),
      ]);

      expect([...rows.keys()].sort()).toEqual([USER_ID, OTHER_USER_ID]);
    });

    it('recovers cleanly via findUniqueOrThrow when concurrent create hits P2002', async () => {
      const stored = existingRow({ profileVersion: 0 });
      const p2002 = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        { code: 'P2002', clientVersion: '7.10.1', meta: { target: ['id'] } },
      );
      const findUnique = vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ ...stored });
      const create = vi.fn().mockRejectedValueOnce(p2002);
      const findUniqueOrThrow = vi.fn().mockResolvedValueOnce({ ...stored });
      const service = new ProfilesService(
        {
          userProfile: { findUnique, create, findUniqueOrThrow },
        } as unknown as PrismaService,
        new OutboxWriterService(),
        createMockAllocator(),
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
      );

      const profile = await service.getOrCreate(USER_ID);

      expect(profile.id).toBe(USER_ID);
      expect(findUniqueOrThrow).toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates displayName, preserves other fields, increments profileVersion and writes one event', async () => {
      const row = existingRow({ profileVersion: 2 });
      const { createService, rows, outboxRows, txUpdate } = createFakePrisma([
        row,
      ]);

      const profile = await createService().update(USER_ID, {
        displayName: 'New Name',
      });

      expect(txUpdate).toHaveBeenCalledExactlyOnceWith({
        where: { id: USER_ID },
        data: { displayName: 'New Name', profileVersion: 3 },
        select: expect.objectContaining({ librisId: true, profileVersion: true }),
      });
      expect(profile).toStrictEqual({
        id: USER_ID,
        librisId: TEST_LIBRIS_SUFFIX,
        displayName: 'New Name',
        bio: row.bio,
        avatarUrl: row.avatarUrl,
        preferredGenres: row.preferredGenres,
        createdAt: row.createdAt,
        updatedAt: profile.updatedAt,
      });
      expect(rows.get(USER_ID)?.profileVersion).toBe(3);

      expect(outboxRows).toHaveLength(1);
      const [event] = outboxRows;
      expect(event.aggregateType).toBe('UserProfile');
      expect(event.aggregateId).toBe(USER_ID);
      expect(event.eventType).toBe('UserProfileUpdated.v1');
      expect(event.eventVersion).toBe(1);
      expect(event.payload).toStrictEqual({
        eventId: event.id,
        eventType: 'UserProfileUpdated.v1',
        eventVersion: 1,
        occurredAt: event.createdAt.toISOString(),
        producer: 'user-service',
        aggregateType: 'UserProfile',
        aggregateId: USER_ID,
        userId: USER_ID,
        profileVersion: 3,
        changedFields: ['displayName'],
        created: false,
        profile: {
          displayName: 'New Name',
          bio: row.bio,
          avatarUrl: row.avatarUrl,
          preferredGenres: [],
          createdAt: row.createdAt.toISOString(),
          updatedAt: profile.updatedAt.toISOString(),
        },
      });
    });

    it('updates only genuinely changed fields and records only those in changedFields', async () => {
      const row = existingRow({
        displayName: 'Same Name',
        bio: 'Old bio',
        avatarUrl: 'https://example.com/same.png',
        profileVersion: 1,
      });
      const { createService, txUpdate, outboxRows } = createFakePrisma([row]);

      const profile = await createService().update(USER_ID, {
        displayName: 'Same Name',
        bio: 'Updated bio',
        avatarUrl: 'https://example.com/same.png',
      });

      expect(txUpdate.mock.calls[0][0].data).toStrictEqual({
        bio: 'Updated bio',
        profileVersion: 2,
      });
      expect(profile.bio).toBe('Updated bio');
      expect(outboxRows).toHaveLength(1);
      expect(outboxRows[0].payload.changedFields).toEqual(['bio']);
      expect(outboxRows[0].payload.created).toBe(false);
    });

    it('treats an existing profile update with no effective changes as a no-op', async () => {
      const row = existingRow({ profileVersion: 4 });
      const { createService, rows, outboxRows, txUpdate } = createFakePrisma([
        row,
      ]);

      const profile = await createService().update(USER_ID, {
        displayName: row.displayName ?? undefined,
        bio: row.bio,
      });

      expect(txUpdate).not.toHaveBeenCalled();
      expect(outboxRows).toHaveLength(0);
      expect(rows.get(USER_ID)?.profileVersion).toBe(4);
      expect(rows.get(USER_ID)?.updatedAt).toEqual(row.updatedAt);
      expect(profile).toStrictEqual({
        id: row.id,
        librisId: TEST_LIBRIS_SUFFIX,
        displayName: row.displayName,
        bio: row.bio,
        avatarUrl: row.avatarUrl,
        preferredGenres: row.preferredGenres,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
    });

    it('emits no second event when the exact same PATCH is repeated', async () => {
      const { createService, rows, outboxRows } = createFakePrisma([
        existingRow({ profileVersion: 1 }),
      ]);
      const service = createService();

      const first = await service.update(USER_ID, { bio: 'Updated once' });
      const second = await service.update(USER_ID, { bio: 'Updated once' });

      expect(outboxRows).toHaveLength(1);
      expect(rows.get(USER_ID)?.profileVersion).toBe(2);
      expect(second).toStrictEqual(first);
    });

    it('increments profileVersion once per meaningful sequential update', async () => {
      const { createService, rows, outboxRows } = createFakePrisma();
      const service = createService();

      await service.update(USER_ID, { displayName: 'Step 1' });
      await service.update(USER_ID, { bio: 'Step 2' });
      await service.update(USER_ID, {
        avatarUrl: 'https://example.com/step3.png',
      });

      expect(rows.get(USER_ID)?.profileVersion).toBe(3);
      expect(outboxRows.map((e) => e.payload.profileVersion)).toEqual([
        1, 2, 3,
      ]);
      expect(outboxRows.map((e) => e.payload.created)).toEqual([
        true,
        false,
        false,
      ]);
    });

    it('clears bio and avatarUrl when given null on an existing profile with non-null values', async () => {
      const { createService, txUpdate, outboxRows } = createFakePrisma([
        existingRow(),
      ]);

      const profile = await createService().update(USER_ID, {
        bio: null,
        avatarUrl: null,
      });

      expect(txUpdate.mock.calls[0][0].data).toStrictEqual({
        bio: null,
        avatarUrl: null,
        profileVersion: 2,
      });
      expect(profile).toMatchObject({
        displayName: 'Reader',
        bio: null,
        avatarUrl: null,
      });
      expect(outboxRows).toHaveLength(1);
      expect(outboxRows[0].payload.changedFields).toEqual(['bio', 'avatarUrl']);
    });

    it('creates a missing profile with meaningful values at version 1 and emits created: true', async () => {
      const { createService, rows, outboxRows } = createFakePrisma();

      const profile = await createService().update(USER_ID, {
        displayName: 'First Name',
        bio: null,
      });

      expect(profile).toMatchObject({
        id: USER_ID,
        displayName: 'First Name',
        bio: null,
        avatarUrl: null,
      });
      expect(rows.get(USER_ID)?.profileVersion).toBe(1);
      expect(outboxRows).toHaveLength(1);
      expect(outboxRows[0].payload).toMatchObject({
        eventType: 'UserProfileUpdated.v1',
        eventVersion: 1,
        userId: USER_ID,
        aggregateId: USER_ID,
        profileVersion: 1,
        changedFields: ['displayName'],
        created: true,
        profile: {
          displayName: 'First Name',
          bio: null,
          avatarUrl: null,
          preferredGenres: [],
        },
      });
    });

    it('creates a missing profile with null-only values at version 0 without inserting an event', async () => {
      const { createService, rows, outboxRows } = createFakePrisma();

      const profile = await createService().update(USER_ID, {
        bio: null,
        avatarUrl: null,
      });

      expect(profile).toMatchObject({
        id: USER_ID,
        displayName: null,
        bio: null,
        avatarUrl: null,
        preferredGenres: [],
      });
      expect(rows.size).toBe(1);
      expect(rows.get(USER_ID)?.profileVersion).toBe(0);
      expect(outboxRows).toHaveLength(0);
    });

    it('emits created: false and version 1 when updating an empty profile previously created by GET', async () => {
      const { createService, rows, outboxRows } = createFakePrisma();
      const service = createService();

      await service.getOrCreate(USER_ID);
      expect(rows.get(USER_ID)?.profileVersion).toBe(0);
      expect(outboxRows).toHaveLength(0);

      await service.update(USER_ID, { displayName: 'After Lazy GET' });

      expect(rows.get(USER_ID)?.profileVersion).toBe(1);
      expect(outboxRows).toHaveLength(1);
      expect(outboxRows[0].payload.profileVersion).toBe(1);
      expect(outboxRows[0].payload.created).toBe(false);
      expect(outboxRows[0].payload.changedFields).toEqual(['displayName']);
    });

    it('scopes the operation by the given user ID and ignores any id in the changes', async () => {
      const { createService, txUpdate, rows } = createFakePrisma([
        existingRow(),
        existingRow({ id: OTHER_USER_ID, displayName: 'Someone else' }),
      ]);

      const changes = { displayName: 'Mine', id: OTHER_USER_ID } as never;
      await createService().update(USER_ID, changes);

      expect(txUpdate.mock.calls[0][0].where).toEqual({ id: USER_ID });
      expect(txUpdate.mock.calls[0][0].data).not.toHaveProperty('id');
      expect(rows.get(OTHER_USER_ID)?.displayName).toBe('Someone else');
    });

    it('serializes concurrent updates on an existing profile without duplicate versions or lost changes', async () => {
      const { createService, rows, outboxRows } = createFakePrisma([
        existingRow({
          displayName: 'Initial',
          bio: null,
          avatarUrl: null,
          profileVersion: 1,
        }),
      ]);
      const service = createService();

      await Promise.all([
        service.update(USER_ID, { displayName: 'Updated Name' }),
        service.update(USER_ID, { bio: 'Updated Bio' }),
        service.update(USER_ID, {
          avatarUrl: 'https://example.com/updated.png',
        }),
      ]);

      const finalRow = rows.get(USER_ID);
      expect(finalRow).toMatchObject({
        displayName: 'Updated Name',
        bio: 'Updated Bio',
        avatarUrl: 'https://example.com/updated.png',
        profileVersion: 4,
      });
      expect(outboxRows).toHaveLength(3);
      expect(outboxRows.map((e) => e.payload.profileVersion)).toEqual([
        2, 3, 4,
      ]);
      expect(outboxRows.every((e) => e.payload.created === false)).toBe(true);
      expect(outboxRows[2].payload.profile).toMatchObject({
        displayName: 'Updated Name',
        bio: 'Updated Bio',
        avatarUrl: 'https://example.com/updated.png',
        preferredGenres: [],
      });
    });

    it('updates preferredGenres, records changedFields and snapshots the list in the outbox event', async () => {
      const row = existingRow({
        preferredGenres: ['fantasy'],
        profileVersion: 1,
      });
      const { createService, txUpdate, outboxRows, rows } = createFakePrisma([
        row,
      ]);

      const profile = await createService().update(USER_ID, {
        preferredGenres: ['fantasy', 'mystery'],
      });

      expect(txUpdate.mock.calls[0][0].data).toStrictEqual({
        preferredGenres: ['fantasy', 'mystery'],
        profileVersion: 2,
      });
      expect(profile.preferredGenres).toEqual(['fantasy', 'mystery']);
      expect(rows.get(USER_ID)?.preferredGenres).toEqual(['fantasy', 'mystery']);
      expect(outboxRows).toHaveLength(1);
      expect(outboxRows[0].payload.changedFields).toEqual(['preferredGenres']);
      expect(outboxRows[0].payload.profile.preferredGenres).toEqual([
        'fantasy',
        'mystery',
      ]);
    });

    it('clears preferredGenres when given an empty array', async () => {
      const row = existingRow({
        preferredGenres: ['romance', 'mystery'],
        profileVersion: 2,
      });
      const { createService, outboxRows } = createFakePrisma([row]);

      const profile = await createService().update(USER_ID, {
        preferredGenres: [],
      });

      expect(profile.preferredGenres).toEqual([]);
      expect(outboxRows[0].payload.changedFields).toEqual(['preferredGenres']);
    });

    it('handles concurrent first-time PATCH requests without duplicate creation events or lost changes', async () => {
      const { createService, rows, outboxRows } = createFakePrisma();
      const service = createService();

      await Promise.all([
        service.update(USER_ID, { displayName: 'Abin' }),
        service.update(USER_ID, { bio: 'Book lover' }),
        service.update(USER_ID, {
          avatarUrl: 'https://example.com/abin.png',
        }),
      ]);

      expect(rows.size).toBe(1);
      expect(rows.get(USER_ID)).toMatchObject({
        id: USER_ID,
        displayName: 'Abin',
        bio: 'Book lover',
        avatarUrl: 'https://example.com/abin.png',
        profileVersion: 3,
      });

      expect(outboxRows).toHaveLength(3);
      expect(outboxRows.map((e) => e.payload.profileVersion)).toEqual([
        1, 2, 3,
      ]);
      const creationEvents = outboxRows.filter((e) => e.payload.created);
      expect(creationEvents).toHaveLength(1);
      expect(creationEvents[0].payload.profileVersion).toBe(1);
    });

    it('emits only a single creation event when identical first-time PATCH requests race', async () => {
      const { createService, rows, outboxRows } = createFakePrisma();
      const service = createService();

      await Promise.all(
        Array.from({ length: 5 }, () =>
          service.update(USER_ID, { displayName: 'Abin' }),
        ),
      );

      expect(rows.size).toBe(1);
      expect(rows.get(USER_ID)?.profileVersion).toBe(1);
      expect(outboxRows).toHaveLength(1);
      expect(outboxRows[0].payload.created).toBe(true);
    });
  });

  describe('transactional rollback and database failures', () => {
    const secretError = () =>
      Object.assign(
        new Error(
          'Invalid `prisma` invocation: connect ECONNREFUSED postgresql://user:secretpw@db:5432/user_db',
        ),
        { name: 'PrismaClientKnownRequestError' },
      );

    let logged: string[];

    beforeEach(() => {
      logged = [];
      vi.spyOn(Logger.prototype, 'error').mockImplementation((message) => {
        logged.push(String(message));
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('rolls back an existing profile update when outbox event insertion fails', async () => {
      const original = existingRow({ profileVersion: 2 });
      const { createService, rows, outboxRows } = createFakePrisma([original], {
        failOutboxCreate: secretError(),
      });

      await expect(
        createService().update(USER_ID, { displayName: 'Rolled Back Name' }),
      ).rejects.toBeInstanceOf(InternalServerErrorException);

      expect(rows.get(USER_ID)).toEqual(original);
      expect(outboxRows).toHaveLength(0);
      expect(logged).toHaveLength(1);
      expect(logged[0]).not.toContain('Rolled Back Name');
    });

    it('rolls back initial profile creation when outbox event insertion fails', async () => {
      const { createService, rows, outboxRows } = createFakePrisma([], {
        failOutboxCreate: secretError(),
      });

      await expect(
        createService().update(USER_ID, { displayName: 'Never Persisted' }),
      ).rejects.toBeInstanceOf(InternalServerErrorException);

      expect(rows.size).toBe(0);
      expect(outboxRows).toHaveLength(0);
      expect(logged).toHaveLength(1);
      expect(logged[0]).not.toContain('Never Persisted');
    });

    it('inserts no outbox event when the profile update itself fails', async () => {
      const original = existingRow({ profileVersion: 1 });
      const { createService, rows, outboxRows, txOutboxCreate } =
        createFakePrisma([original], {
          failUpdate: secretError(),
        });

      await expect(
        createService().update(USER_ID, { displayName: 'Will Fail' }),
      ).rejects.toBeInstanceOf(InternalServerErrorException);

      expect(txOutboxCreate).not.toHaveBeenCalled();
      expect(rows.get(USER_ID)).toEqual(original);
      expect(outboxRows).toHaveLength(0);
    });

    it.each([
      ['getOrCreate', (s: ProfilesService) => s.getOrCreate(USER_ID)],
      [
        'update',
        (s: ProfilesService) =>
          s.update(USER_ID, { displayName: 'Secret Name' }),
      ],
    ])(
      '%s hides database error details from the caller and the log',
      async (_n, call) => {
        const failureError = secretError();
        const findUnique = vi.fn().mockRejectedValue(failureError);
        const $transaction = vi.fn().mockRejectedValue(failureError);
        const service = new ProfilesService(
          {
            userProfile: { findUnique },
            $transaction,
          } as unknown as PrismaService,
          new OutboxWriterService(),
          createMockAllocator(),
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
        );

        const failure = await call(service).catch((error: unknown) => error);

        expect(failure).toBeInstanceOf(InternalServerErrorException);
        const text =
          JSON.stringify((failure as Error).message) +
          JSON.stringify(
            (failure as InternalServerErrorException).getResponse(),
          );
        expect(text).not.toMatch(
          /prisma|secretpw|postgresql|ECONNREFUSED|user_db/i,
        );
        expect(logged).toHaveLength(1);
        expect(logged[0]).not.toMatch(
          /secretpw|postgresql|ECONNREFUSED|Secret Name/,
        );
      },
    );
  });
});
