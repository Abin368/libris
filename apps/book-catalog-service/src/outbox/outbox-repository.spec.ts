import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { OUTBOX_ERROR_CODES } from './outbox-error.js';
import { OutboxRepository } from './outbox-repository.js';
import type { OutboxLeaseOwnership } from './outbox-repository.types.js';

const ID_A = '0192f5a0-0000-7000-8000-00000000000a';
const ID_B = '0192f5a0-0000-7000-8000-00000000000b';
const ID_C = '0192f5a0-0000-7000-8000-00000000000c';

const LOCKED_AT = new Date('2026-11-30T10:00:00.123Z');
const INSTANCE = 'book-catalog-service:host:1:abc123';

const lease: OutboxLeaseOwnership = {
  id: ID_A,
  lockedBy: INSTANCE,
  lockedAt: LOCKED_AT,
};

function dbRow(
  id: string,
  nextRetryAt: string,
  createdAt: string,
): Record<string, unknown> {
  return {
    id,
    aggregateType: 'UserProfile',
    aggregateId: '0192f5a0-0000-7000-8000-000000000001',
    eventType: 'UserProfileUpdated.v1',
    eventVersion: 1,
    payload: { eventId: id },
    retryCount: 0,
    nextRetryAt: new Date(nextRetryAt),
    createdAt: new Date(createdAt),
    lockedAt: LOCKED_AT,
    lockedBy: INSTANCE,
  };
}

function setup(): {
  repo: OutboxRepository;
  queryRaw: ReturnType<typeof vi.fn>;
  executeRaw: ReturnType<typeof vi.fn>;
  lastSql: () => Prisma.Sql;
} {
  const queryRaw = vi.fn().mockResolvedValue([]);
  const executeRaw = vi.fn().mockResolvedValue(1);
  const prisma = {
    $queryRaw: queryRaw,
    $executeRaw: executeRaw,
  } as unknown as PrismaService;
  const lastSql = (): Prisma.Sql => {
    const calls = [...queryRaw.mock.calls, ...executeRaw.mock.calls];
    return calls[calls.length - 1][0] as Prisma.Sql;
  };
  return { repo: new OutboxRepository(prisma), queryRaw, executeRaw, lastSql };
}

const normalise = (sql: string): string => sql.replace(/\s+/g, ' ').trim();

describe('OutboxRepository', () => {
  describe('claimBatch', () => {
    it('returns the rows supplied by the database', async () => {
      const { repo, queryRaw } = setup();
      queryRaw.mockResolvedValue([
        dbRow(ID_A, '2026-11-30T09:00:00Z', '2026-11-30T09:00:00Z'),
      ]);

      const events = await repo.claimBatch(10, 30_000, INSTANCE);

      expect(events).toEqual([
        {
          id: ID_A,
          aggregateType: 'UserProfile',
          aggregateId: '0192f5a0-0000-7000-8000-000000000001',
          eventType: 'UserProfileUpdated.v1',
          eventVersion: 1,
          payload: { eventId: ID_A },
          retryCount: 0,
          nextRetryAt: new Date('2026-11-30T09:00:00Z'),
          createdAt: new Date('2026-11-30T09:00:00Z'),
          lockedAt: LOCKED_AT,
          lockedBy: INSTANCE,
        },
      ]);
    });

    it('sorts by nextRetryAt, then createdAt, then id in application code', async () => {
      const { repo, queryRaw } = setup();
      queryRaw.mockResolvedValue([
        dbRow(ID_C, '2026-11-30T09:00:02Z', '2026-11-30T08:00:00Z'),
        dbRow(ID_B, '2026-11-30T09:00:01Z', '2026-11-30T08:00:02Z'),
        dbRow(ID_A, '2026-11-30T09:00:01Z', '2026-11-30T08:00:02Z'),
        dbRow(
          '0192f5a0-0000-7000-8000-00000000000d',
          '2026-11-30T09:00:01Z',
          '2026-11-30T08:00:01Z',
        ),
      ]);

      const events = await repo.claimBatch(10, 30_000, INSTANCE);

      expect(events.map((e) => e.id)).toEqual([
        '0192f5a0-0000-7000-8000-00000000000d', // same nextRetryAt, older createdAt
        ID_A, // tie on both timestamps: id ascending
        ID_B,
        ID_C, // later nextRetryAt
      ]);
    });

    it('passes batch size, lease duration and instance id as bound parameters', async () => {
      const { repo, lastSql } = setup();

      await repo.claimBatch(25, 45_000, INSTANCE);

      const sql = lastSql();
      expect(sql.values).toEqual([45_000, 25, INSTANCE]);
      expect(sql.text).not.toContain(INSTANCE);
      expect(sql.text).not.toContain('45000');
    });

    it('builds one atomic CTE with SKIP LOCKED and the pending-index predicate', async () => {
      const { repo, queryRaw, executeRaw, lastSql } = setup();

      await repo.claimBatch(5, 1_000, INSTANCE);

      expect(queryRaw).toHaveBeenCalledTimes(1);
      expect(executeRaw).not.toHaveBeenCalled();
      const sql = normalise(lastSql().text);
      expect(sql).toMatch(/^WITH candidates AS \(/);
      expect(sql).toContain(`WHERE "status" = 'PENDING'`);
      expect(sql).toContain(`"next_retry_at" <= NOW()`);
      expect(sql).toContain(
        `"locked_at" IS NULL OR "locked_at" <= NOW() - ($1::double precision * INTERVAL '1 millisecond')`,
      );
      expect(sql).toContain(
        `ORDER BY "next_retry_at", "created_at", "id" LIMIT $2::integer FOR UPDATE SKIP LOCKED`,
      );
      expect(sql).toContain(`"locked_at" = NOW()`);
      expect(sql).toContain(`"locked_by" = $3`);
      // Top-level UPDATE keeps status = 'PENDING' for the partial index.
      expect(sql).toContain(`AND e."status" = 'PENDING' RETURNING`);
      expect(sql).not.toMatch(/"status"\s*=\s*'(PUBLISHED|FAILED)'/);
    });

    it('returns an empty array when nothing is due', async () => {
      const { repo, queryRaw } = setup();
      queryRaw.mockResolvedValue([]);

      await expect(repo.claimBatch(10, 30_000, INSTANCE)).resolves.toEqual([]);
    });

    it('rejects malformed database rows', async () => {
      const { repo, queryRaw } = setup();
      queryRaw.mockResolvedValue([{ id: ID_A }]);

      await expect(repo.claimBatch(10, 30_000, INSTANCE)).rejects.toThrow(
        TypeError,
      );
    });

    it.each([
      [0, 1000, INSTANCE],
      [-1, 1000, INSTANCE],
      [1.5, 1000, INSTANCE],
      [Number.NaN, 1000, INSTANCE],
      [10, 0, INSTANCE],
      [10, -5, INSTANCE],
      [10, Number.POSITIVE_INFINITY, INSTANCE],
      [10, 1000, ''],
      [10, 1000, '   '],
    ])(
      'rejects invalid input (%s, %s, %j) without querying',
      async (batch, leaseMs, id) => {
        const { repo, queryRaw } = setup();

        await expect(repo.claimBatch(batch, leaseMs, id)).rejects.toThrow();
        expect(queryRaw).not.toHaveBeenCalled();
      },
    );
  });

  describe('fenced updates', () => {
    const fencing = (sql: string): void => {
      const text = normalise(sql);
      expect(text).toContain(`WHERE "id" = $`);
      expect(text).toMatch(
        /"id" = \$\d+::uuid AND "status" = 'PENDING' AND "locked_by" = \$\d+ AND "locked_at" = \$\d+::timestamptz$/,
      );
    };

    it('markPublished checks id, status, locked_by and the exact locked_at', async () => {
      const { repo, executeRaw, lastSql } = setup();

      await expect(repo.markPublished(lease)).resolves.toBe(true);

      expect(executeRaw).toHaveBeenCalledTimes(1);
      const sql = lastSql();
      fencing(sql.text);
      expect(sql.values).toEqual([ID_A, INSTANCE, LOCKED_AT]);
      const text = normalise(sql.text);
      expect(text).toContain(`"status" = 'PUBLISHED'`);
      expect(text).toContain(`"published_at" = NOW()`);
      expect(text).toContain(
        `"locked_at" = NULL, "locked_by" = NULL, "last_error" = NULL`,
      );
    });

    it('scheduleRetry updates retry fields, keeps PENDING and clears the lease', async () => {
      const { repo, lastSql } = setup();
      const nextRetryAt = new Date('2026-11-30T10:05:00.000Z');

      await expect(
        repo.scheduleRetry(lease, {
          nextRetryCount: 3,
          nextRetryAt,
          errorCode: 'PUBLISH_TIMEOUT',
        }),
      ).resolves.toBe(true);

      const sql = lastSql();
      fencing(sql.text);
      expect(sql.values).toEqual([
        3,
        nextRetryAt,
        'PUBLISH_TIMEOUT',
        ID_A,
        INSTANCE,
        LOCKED_AT,
      ]);
      const text = normalise(sql.text);
      expect(text).toContain(`"retry_count" = $1::integer`);
      expect(text).toContain(`"next_retry_at" = $2::timestamptz`);
      expect(text).toContain(`"last_error" = $3`);
      expect(text).toContain(`"locked_at" = NULL, "locked_by" = NULL`);
      expect(text).not.toMatch(/SET "status"|"status" = '(PUBLISHED|FAILED)'/);
    });

    it('markFailed sets FAILED, retry count and error and leaves published_at alone', async () => {
      const { repo, lastSql } = setup();

      await expect(
        repo.markFailed(lease, { retryCount: 5, errorCode: 'PUBLISH_NACK' }),
      ).resolves.toBe(true);

      const sql = lastSql();
      fencing(sql.text);
      expect(sql.values).toEqual([
        5,
        'PUBLISH_NACK',
        ID_A,
        INSTANCE,
        LOCKED_AT,
      ]);
      const text = normalise(sql.text);
      expect(text).toContain(`"status" = 'FAILED'`);
      expect(text).toContain(`"retry_count" = $1::integer`);
      expect(text).toContain(`"last_error" = $2`);
      expect(text).toContain(`"locked_at" = NULL, "locked_by" = NULL`);
      expect(text).not.toContain('published_at');
    });

    it('releaseLease only clears the lease', async () => {
      const { repo, lastSql } = setup();

      await expect(repo.releaseLease(lease)).resolves.toBe(true);

      const sql = lastSql();
      fencing(sql.text);
      expect(sql.values).toEqual([ID_A, INSTANCE, LOCKED_AT]);
      const text = normalise(sql.text);
      expect(text).toMatch(/SET "locked_at" = NULL, "locked_by" = NULL WHERE/);
      expect(text).not.toContain('retry_count');
      expect(text).not.toContain('next_retry_at');
      expect(text).not.toContain('last_error');
      expect(text).not.toMatch(/SET[^W]*"status"/);
    });

    it('reports a stale lease (zero updated rows) as false for every operation', async () => {
      const { repo, executeRaw } = setup();
      executeRaw.mockResolvedValue(0);

      await expect(repo.markPublished(lease)).resolves.toBe(false);
      await expect(
        repo.scheduleRetry(lease, {
          nextRetryCount: 1,
          nextRetryAt: new Date(),
          errorCode: 'PUBLISH_FAILED',
        }),
      ).resolves.toBe(false);
      await expect(
        repo.markFailed(lease, { retryCount: 1, errorCode: 'PUBLISH_FAILED' }),
      ).resolves.toBe(false);
      await expect(repo.releaseLease(lease)).resolves.toBe(false);
    });

    it('fences on the exact lockedAt, so a reclaim by the same instance is stale', async () => {
      const { repo, executeRaw } = setup();
      const reclaimedAt = new Date(LOCKED_AT.getTime() + 60_000);

      await repo.markPublished({ ...lease, lockedAt: reclaimedAt });
      await repo.markPublished(lease);

      const [first, second] = executeRaw.mock.calls.map(
        (call) => (call[0] as Prisma.Sql).values,
      );
      expect(first).toEqual([ID_A, INSTANCE, reclaimedAt]);
      expect(second).toEqual([ID_A, INSTANCE, LOCKED_AT]);
      expect(first).not.toEqual(second);
    });

    it('treats any count other than exactly one as not updated', async () => {
      const { repo, executeRaw } = setup();
      executeRaw.mockResolvedValue(2);

      await expect(repo.markPublished(lease)).resolves.toBe(false);
    });

    it('stores only allowlisted error codes', async () => {
      const { repo, executeRaw } = setup();

      for (const errorCode of OUTBOX_ERROR_CODES) {
        await repo.markFailed(lease, { retryCount: 1, errorCode });
      }
      expect(executeRaw).toHaveBeenCalledTimes(OUTBOX_ERROR_CODES.length);
    });

    it('rejects invalid ownership and values without querying', async () => {
      const { repo, executeRaw } = setup();
      const retry = {
        nextRetryCount: 1,
        nextRetryAt: new Date(),
        errorCode: 'PUBLISH_FAILED' as const,
      };

      await expect(
        repo.markPublished({ ...lease, id: 'nope' }),
      ).rejects.toThrow(TypeError);
      await expect(
        repo.markPublished({ ...lease, lockedBy: '' }),
      ).rejects.toThrow(TypeError);
      await expect(
        repo.markPublished({ ...lease, lockedAt: new Date('invalid') }),
      ).rejects.toThrow(TypeError);
      await expect(
        repo.releaseLease({
          ...lease,
          lockedAt: '2026-01-01' as unknown as Date,
        }),
      ).rejects.toThrow(TypeError);
      await expect(
        repo.scheduleRetry(lease, { ...retry, nextRetryCount: -1 }),
      ).rejects.toThrow(RangeError);
      await expect(
        repo.scheduleRetry(lease, { ...retry, nextRetryCount: 1.5 }),
      ).rejects.toThrow(RangeError);
      await expect(
        repo.scheduleRetry(lease, { ...retry, nextRetryAt: new Date('x') }),
      ).rejects.toThrow(TypeError);
      await expect(
        repo.scheduleRetry(lease, {
          ...retry,
          errorCode: 'connect ECONNREFUSED amqp://user:pass@host' as never,
        }),
      ).rejects.toThrow(TypeError);
      await expect(
        repo.markFailed(lease, { retryCount: -1, errorCode: 'PUBLISH_FAILED' }),
      ).rejects.toThrow(RangeError);
      await expect(
        repo.markFailed(lease, {
          retryCount: 1,
          errorCode: "x'; DROP TABLE outbox_events; --" as never,
        }),
      ).rejects.toThrow(TypeError);

      expect(executeRaw).not.toHaveBeenCalled();
    });
  });
});
