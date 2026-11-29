import { InternalServerErrorException, Logger } from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service.js';
import { ProfilesService } from './profiles.service.js';

const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const OTHER_USER_ID = '0192f5a0-0000-7000-8000-000000000002';

interface Row {
  id: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface UpsertArgs {
  where: { id: string };
  create: Partial<Row> & { id: string };
  update: Partial<Row>;
  select: Record<string, true>;
}

/**
 * An in-memory stand-in for `userProfile.upsert` that behaves like the real
 * atomic `INSERT ... ON CONFLICT`: the check and the write cannot interleave,
 * even when callers run concurrently.
 */
function createFakePrisma(initial: Row[] = []) {
  const rows = new Map(initial.map((row) => [row.id, row]));
  const upsert = vi.fn(async (args: UpsertArgs): Promise<Row> => {
    await Promise.resolve(); // yield, so concurrent callers interleave
    const existing = rows.get(args.where.id);
    if (existing) {
      const updated = { ...existing, ...args.update };
      if (Object.keys(args.update).length > 0) {
        updated.updatedAt = new Date('2026-02-02T00:00:00.000Z');
      }
      rows.set(existing.id, updated);
      return updated;
    }
    const now = new Date('2026-01-01T00:00:00.000Z');
    const created: Row = {
      displayName: null,
      bio: null,
      avatarUrl: null,
      createdAt: now,
      updatedAt: now,
      ...args.create,
    };
    rows.set(created.id, created);
    return created;
  });
  return {
    rows,
    upsert,
    prisma: { userProfile: { upsert } } as unknown as PrismaService,
  };
}

const existingRow = (overrides: Partial<Row> = {}): Row => ({
  id: USER_ID,
  displayName: 'Reader',
  bio: 'Hello',
  avatarUrl: 'https://example.com/a.png',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

describe('ProfilesService', () => {
  describe('getOrCreate', () => {
    it('returns an existing profile unchanged', async () => {
      const row = existingRow();
      const { prisma, upsert } = createFakePrisma([row]);

      const profile = await new ProfilesService(prisma).getOrCreate(USER_ID);

      expect(profile).toEqual(row);
      expect(upsert.mock.calls[0][0].update).toEqual({});
    });

    it('creates an empty profile with the authenticated UUID when missing', async () => {
      const { prisma, rows } = createFakePrisma();

      const profile = await new ProfilesService(prisma).getOrCreate(USER_ID);

      expect(profile).toMatchObject({
        id: USER_ID,
        displayName: null,
        bio: null,
        avatarUrl: null,
      });
      expect(profile.createdAt).toBeInstanceOf(Date);
      expect(profile.updatedAt).toBeInstanceOf(Date);
      expect([...rows.keys()]).toEqual([USER_ID]);
    });

    it('scopes the operation by the given user ID and selects explicit fields', async () => {
      const { prisma, upsert } = createFakePrisma();

      await new ProfilesService(prisma).getOrCreate(USER_ID);

      expect(upsert).toHaveBeenCalledWith({
        where: { id: USER_ID },
        create: { id: USER_ID },
        update: {},
        select: {
          id: true,
          displayName: true,
          bio: true,
          avatarUrl: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    });

    it('does not create duplicates for concurrent first requests', async () => {
      const { prisma, rows, upsert } = createFakePrisma();
      const service = new ProfilesService(prisma);

      const results = await Promise.all(
        Array.from({ length: 10 }, () => service.getOrCreate(USER_ID)),
      );

      // Each request is a single atomic upsert: no separate find-then-create.
      expect(upsert).toHaveBeenCalledTimes(10);
      expect(rows.size).toBe(1);
      for (const result of results) {
        expect(result.id).toBe(USER_ID);
        expect(result.createdAt).toEqual(results[0].createdAt);
      }
    });

    it('keeps different users in different profiles', async () => {
      const { prisma, rows } = createFakePrisma();
      const service = new ProfilesService(prisma);

      await Promise.all([
        service.getOrCreate(USER_ID),
        service.getOrCreate(OTHER_USER_ID),
      ]);

      expect([...rows.keys()].sort()).toEqual([USER_ID, OTHER_USER_ID]);
    });
  });

  describe('update', () => {
    it('updates displayName and preserves the other fields', async () => {
      const row = existingRow();
      const { prisma, upsert } = createFakePrisma([row]);

      const profile = await new ProfilesService(prisma).update(USER_ID, {
        displayName: 'New Name',
      });

      expect(upsert.mock.calls[0][0].update).toStrictEqual({
        displayName: 'New Name',
      });
      expect(profile).toMatchObject({
        displayName: 'New Name',
        bio: row.bio,
        avatarUrl: row.avatarUrl,
      });
    });

    it('updates bio and avatarUrl', async () => {
      const { prisma } = createFakePrisma([existingRow()]);

      const profile = await new ProfilesService(prisma).update(USER_ID, {
        bio: 'New bio',
        avatarUrl: 'https://example.com/new.png',
      });

      expect(profile).toMatchObject({
        displayName: 'Reader',
        bio: 'New bio',
        avatarUrl: 'https://example.com/new.png',
      });
    });

    it('clears bio and avatarUrl when given null', async () => {
      const { prisma, upsert } = createFakePrisma([existingRow()]);

      const profile = await new ProfilesService(prisma).update(USER_ID, {
        bio: null,
        avatarUrl: null,
      });

      expect(upsert.mock.calls[0][0].update).toStrictEqual({
        bio: null,
        avatarUrl: null,
      });
      expect(profile).toMatchObject({
        displayName: 'Reader',
        bio: null,
        avatarUrl: null,
      });
    });

    it('never sends omitted fields to the database', async () => {
      const { prisma, upsert } = createFakePrisma([existingRow()]);

      await new ProfilesService(prisma).update(USER_ID, { bio: 'Only bio' });

      const args = upsert.mock.calls[0][0];
      expect(args.update).toStrictEqual({ bio: 'Only bio' });
      expect(args.create).toStrictEqual({ id: USER_ID, bio: 'Only bio' });
    });

    it('creates a missing profile with the authenticated UUID and the changes', async () => {
      const { prisma, rows } = createFakePrisma();

      const profile = await new ProfilesService(prisma).update(USER_ID, {
        displayName: 'First Name',
        bio: null,
      });

      expect(profile).toMatchObject({
        id: USER_ID,
        displayName: 'First Name',
        bio: null,
        avatarUrl: null,
      });
      expect(rows.size).toBe(1);
    });

    it('scopes the operation by the given user ID and ignores any id in the changes', async () => {
      const { prisma, upsert, rows } = createFakePrisma([
        existingRow(),
        existingRow({ id: OTHER_USER_ID, displayName: 'Someone else' }),
      ]);

      // The schema rejects `id`, but even if one slipped through it must not win.
      const changes = { displayName: 'Mine', id: OTHER_USER_ID } as never;
      await new ProfilesService(prisma).update(USER_ID, changes);

      expect(upsert.mock.calls[0][0].where).toEqual({ id: USER_ID });
      expect(upsert.mock.calls[0][0].create.id).toBe(USER_ID);
      expect(upsert.mock.calls[0][0].update).not.toHaveProperty('id');
      expect(rows.get(OTHER_USER_ID)?.displayName).toBe('Someone else');
    });

    it('lets concurrent first updates create a single profile', async () => {
      const { prisma, rows } = createFakePrisma();
      const service = new ProfilesService(prisma);

      await Promise.all([
        service.update(USER_ID, { displayName: 'A' }),
        service.update(USER_ID, { bio: 'B' }),
        service.getOrCreate(USER_ID),
      ]);

      expect(rows.size).toBe(1);
    });
  });

  describe('database failures', () => {
    const secretError = () =>
      Object.assign(
        new Error(
          'Invalid `prisma.userProfile.upsert()` invocation: connect ECONNREFUSED postgresql://user:secretpw@db:5432/user_db',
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
        const upsert = vi.fn().mockRejectedValue(secretError());
        const service = new ProfilesService({
          userProfile: { upsert },
        } as unknown as PrismaService);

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
