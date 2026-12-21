import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { LibrisIdAllocator } from './libris-id.allocator.js';
import { ProfilesService } from './profiles.service.js';

const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const ORIGINAL_SUFFIX = 'ABCDEFGH';
const ASSIGNED_SUFFIX = 'ASSIGNED1';
const FIRST_SUFFIX = 'FIRSTAAA';
const SECOND_SUFFIX = 'SECONDBB';

type StoredRow = {
  id: string;
  librisId: string | null;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  preferredGenres: string[];
  profileVersion: number;
  createdAt: Date;
  updatedAt: Date;
};

const baseRow = (overrides: Partial<StoredRow> = {}): StoredRow => ({
  id: USER_ID,
  librisId: null,
  displayName: 'Reader',
  bio: null,
  avatarUrl: null,
  preferredGenres: [],
  profileVersion: 0,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

function sqlText(strings: TemplateStringsArray): string {
  return strings.join('?');
}

function isLibrisIdUpdateSql(strings: TemplateStringsArray): boolean {
  return /UPDATE "user_profiles"[\s\S]*SET "libris_id"/.test(sqlText(strings));
}

function isLockSql(strings: TemplateStringsArray): boolean {
  return /FOR UPDATE/.test(sqlText(strings));
}

describe('ProfilesService Libris ID immutability', () => {
  it('never writes librisId from PATCH updates', async () => {
    const row = baseRow({ librisId: ORIGINAL_SUFFIX, profileVersion: 1 });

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
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

    const profile = await service.update(USER_ID, { displayName: 'New' });

    expect(profile.librisId).toBe(ORIGINAL_SUFFIX);
    expect(txUpdate.mock.calls[0][0].data).not.toHaveProperty('librisId');
    expect(allocateForInsert).not.toHaveBeenCalled();
  });
});

describe('ProfilesService ensureLibrisIdOnReadIfMissing concurrency', () => {
  it('avoids locking when the profile already has a Libris ID', async () => {
    const row = baseRow({ librisId: ORIGINAL_SUFFIX });
    const $transaction = vi.fn();
    const findUnique = vi.fn().mockResolvedValue(row);
    const allocateForInsert = vi.fn();

    const service = new ProfilesService(
      {
        userProfile: { findUnique },
        $transaction,
      } as unknown as PrismaService,
      new OutboxWriterService(),
      { allocateForInsert } as unknown as LibrisIdAllocator,
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

    const profile = await service.getById(USER_ID);

    expect(profile.librisId).toBe(ORIGINAL_SUFFIX);
    expect($transaction).not.toHaveBeenCalled();
    expect(allocateForInsert).not.toHaveBeenCalled();
  });

  it('preserves an ID assigned by another concurrent transaction after lock', async () => {
    const nullRow = baseRow();
    const assignedRow = baseRow({ librisId: ASSIGNED_SUFFIX });
    const findUnique = vi.fn().mockResolvedValue(nullRow);
    const $queryRaw = vi.fn().mockResolvedValue([assignedRow]);
    const allocateForInsert = vi.fn();
    const $transaction = vi.fn(async (cb) =>
      cb({
        $queryRaw,
        userProfile: {},
      }),
    );

    const service = new ProfilesService(
      {
        userProfile: { findUnique },
        $transaction,
      } as unknown as PrismaService,
      new OutboxWriterService(),
      { allocateForInsert } as unknown as LibrisIdAllocator,
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

    const profile = await service.getById(USER_ID);

    expect(profile.librisId).toBe(ASSIGNED_SUFFIX);
    expect(profile.updatedAt).toEqual(assignedRow.updatedAt);
    expect(allocateForInsert).not.toHaveBeenCalled();
    expect($queryRaw).toHaveBeenCalledTimes(1);
    expect(isLockSql($queryRaw.mock.calls[0]?.[0] as TemplateStringsArray)).toBe(
      true,
    );
  });

  it('assigns under FOR UPDATE with a conditional update that preserves timestamps', async () => {
    const nullRow = baseRow();
    const assigned = baseRow({ librisId: ASSIGNED_SUFFIX });
    const findUnique = vi.fn().mockResolvedValue(nullRow);
    const $queryRaw = vi
      .fn()
      .mockResolvedValueOnce([nullRow])
      .mockResolvedValueOnce([assigned]);

    const allocateForInsert = vi.fn(
      async (
        insert: (librisId: string) => Promise<StoredRow>,
        _isConflict: (error: unknown) => boolean,
      ) => insert(ASSIGNED_SUFFIX),
    );

    const $transaction = vi.fn(async (cb) =>
      cb({
        $queryRaw,
        userProfile: {},
      }),
    );

    const service = new ProfilesService(
      {
        userProfile: { findUnique },
        $transaction,
      } as unknown as PrismaService,
      new OutboxWriterService(),
      { allocateForInsert } as unknown as LibrisIdAllocator,
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

    const profile = await service.getById(USER_ID);

    expect(profile.librisId).toBe(ASSIGNED_SUFFIX);
    expect(profile.updatedAt).toEqual(nullRow.updatedAt);
    expect(allocateForInsert).toHaveBeenCalledTimes(1);
    expect($queryRaw).toHaveBeenCalledTimes(2);
    expect(isLockSql($queryRaw.mock.calls[0]?.[0] as TemplateStringsArray)).toBe(
      true,
    );
    expect(
      isLibrisIdUpdateSql($queryRaw.mock.calls[1]?.[0] as TemplateStringsArray),
    ).toBe(true);
  });

  it('retries allocation when a libris_id unique collision occurs', async () => {
    const nullRow = baseRow();
    const assigned = baseRow({ librisId: ASSIGNED_SUFFIX });
    const findUnique = vi.fn().mockResolvedValue(nullRow);
    const collision = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['libris_id'] },
    });

    let updateAttempts = 0;
    const $queryRaw = vi.fn(
      async (strings: TemplateStringsArray, ..._values: unknown[]) => {
        if (isLockSql(strings)) {
          return [nullRow];
        }
        if (isLibrisIdUpdateSql(strings)) {
          updateAttempts += 1;
          if (updateAttempts === 1) {
            throw collision;
          }
          return [assigned];
        }
        return [];
      },
    );

    const allocateForInsert = vi.fn(
      async (
        insert: (librisId: string) => Promise<StoredRow>,
        isConflict: (error: unknown) => boolean,
      ) => {
        try {
          return await insert('COLLIDE1');
        } catch (error) {
          if (!isConflict(error)) {
            throw error;
          }
          return insert(ASSIGNED_SUFFIX);
        }
      },
    );

    const $transaction = vi.fn(async (cb) =>
      cb({
        $queryRaw,
        userProfile: {},
      }),
    );

    const service = new ProfilesService(
      {
        userProfile: { findUnique },
        $transaction,
      } as unknown as PrismaService,
      new OutboxWriterService(),
      { allocateForInsert } as unknown as LibrisIdAllocator,
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

    const profile = await service.getById(USER_ID);

    expect(profile.librisId).toBe(ASSIGNED_SUFFIX);
    expect(updateAttempts).toBe(2);
  });

  it('rolls back when the assignment transaction fails', async () => {
    const nullRow = baseRow();
    const findUnique = vi.fn().mockResolvedValue(nullRow);
    const $transaction = vi.fn().mockRejectedValue(new Error('db down'));
    const allocateForInsert = vi.fn();

    const service = new ProfilesService(
      {
        userProfile: { findUnique },
        $transaction,
      } as unknown as PrismaService,
      new OutboxWriterService(),
      { allocateForInsert } as unknown as LibrisIdAllocator,
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

    await expect(service.getById(USER_ID)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
    expect(allocateForInsert).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when the profile disappears before lock', async () => {
    const nullRow = baseRow();
    const findUnique = vi.fn().mockResolvedValue(nullRow);
    const $queryRaw = vi.fn().mockResolvedValue([]);
    const allocateForInsert = vi.fn();
    const $transaction = vi.fn(async (cb) =>
      cb({
        $queryRaw,
        userProfile: {},
      }),
    );

    const service = new ProfilesService(
      {
        userProfile: { findUnique },
        $transaction,
      } as unknown as PrismaService,
      new OutboxWriterService(),
      { allocateForInsert } as unknown as LibrisIdAllocator,
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

    await expect(service.getById(USER_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(allocateForInsert).not.toHaveBeenCalled();
  });

  it('serialises two concurrent NULL-ID reads so only one assignment wins', async () => {
    const nullRow = baseRow();
    const findUnique = vi.fn().mockResolvedValue(nullRow);

    let storedId: string | null = null;
    let lockHeld = false;
    const lockWaiters: Array<() => void> = [];

    const acquireLock = async (): Promise<void> => {
      if (!lockHeld) {
        lockHeld = true;
        return;
      }
      await new Promise<void>((resolve) => {
        lockWaiters.push(resolve);
      });
      lockHeld = true;
    };

    const releaseLock = (): void => {
      lockHeld = false;
      const next = lockWaiters.shift();
      if (next) {
        next();
      }
    };

    const $queryRaw = vi.fn(
      async (strings: TemplateStringsArray, ...values: unknown[]) => {
        if (isLockSql(strings)) {
          await acquireLock();
          return [baseRow({ librisId: storedId })];
        }
        if (isLibrisIdUpdateSql(strings)) {
          if (storedId !== null) {
            return [];
          }
          const candidate = values[0];
          if (typeof candidate !== 'string') {
            throw new Error('missing libris id in update');
          }
          storedId = candidate;
          return [baseRow({ librisId: storedId })];
        }
        return [];
      },
    );

    let assignmentCount = 0;
    const allocateForInsert = vi.fn(
      async (
        insert: (librisId: string) => Promise<StoredRow>,
        _isConflict: (error: unknown) => boolean,
      ) => {
        assignmentCount += 1;
        const suffix = assignmentCount === 1 ? FIRST_SUFFIX : SECOND_SUFFIX;
        return insert(suffix);
      },
    );

    const $transaction = vi.fn(async (cb) => {
      try {
        return await cb({
          $queryRaw,
          userProfile: {},
        });
      } finally {
        releaseLock();
      }
    });

    const service = new ProfilesService(
      {
        userProfile: { findUnique },
        $transaction,
      } as unknown as PrismaService,
      new OutboxWriterService(),
      { allocateForInsert } as unknown as LibrisIdAllocator,
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

    const [first, second] = await Promise.all([
      service.getById(USER_ID),
      service.getById(USER_ID),
    ]);

    expect(first.librisId).toBe(second.librisId);
    expect(first.librisId).toBe(FIRST_SUFFIX);
    expect(storedId).toBe(FIRST_SUFFIX);
    expect(allocateForInsert).toHaveBeenCalledTimes(1);
    expect($transaction).toHaveBeenCalledTimes(2);
  });

  it('preserves the first assigned ID when the conditional update returns empty', async () => {
    const nullRow = baseRow();
    const findUnique = vi.fn().mockResolvedValue(nullRow);
    const existing = baseRow({ librisId: ORIGINAL_SUFFIX });

    const $queryRaw = vi
      .fn()
      .mockResolvedValueOnce([nullRow])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([existing]);

    const allocateForInsert = vi.fn(
      async (
        insert: (librisId: string) => Promise<StoredRow>,
        _isConflict: (error: unknown) => boolean,
      ) => insert('SHOULDNOT'),
    );

    const $transaction = vi.fn(async (cb) =>
      cb({
        $queryRaw,
        userProfile: {},
      }),
    );

    const service = new ProfilesService(
      {
        userProfile: { findUnique },
        $transaction,
      } as unknown as PrismaService,
      new OutboxWriterService(),
      { allocateForInsert } as unknown as LibrisIdAllocator,
      {
        isHiddenPair: async () => false,
        hiddenIdsAmong: async () => new Set(),
        hiddenPeerIds: async () => [],
      } as never,
    );

    const profile = await service.getById(USER_ID);

    expect(profile.librisId).toBe(ORIGINAL_SUFFIX);
    expect(allocateForInsert).toHaveBeenCalledTimes(1);
  });
});
