import { Inject, Injectable } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  isOutboxErrorCode,
  OUTBOX_LAST_ERROR_MAX_LENGTH,
} from './outbox-error.js';
import type { OutboxErrorCode } from './outbox-error.js';
import type {
  ClaimedOutboxEvent,
  OutboxClaimResult,
  OutboxFailure,
  OutboxFencedUpdateResult,
  OutboxLeaseOwnership,
  OutboxRetrySchedule,
} from './outbox-repository.types.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Largest value of a PostgreSQL `integer` column / parameter. */
const INT4_MAX = 2_147_483_647;

/**
 * Persistence for the outbox publisher: claiming due events under a lease and
 * finalising them. It talks only to PostgreSQL; it never publishes, polls or
 * decides retry delays (that is `OutboxRetryPolicy`).
 *
 * Every statement is parameterised (`Prisma.sql`); no value is concatenated
 * into SQL text. No operation keeps a transaction open: each is one atomic
 * statement, so nothing is held while the publisher talks to the broker.
 * All lease times come from the database clock (`NOW()`).
 */
@Injectable()
export class OutboxRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Atomically leases up to `batchSize` due `PENDING` events to `instanceId`.
   *
   * An event is due when `next_retry_at <= NOW()` and it is unlocked or its
   * lease is older than `leaseMs` (an expired lease is simply replaced). The
   * inner SELECT uses `FOR UPDATE SKIP LOCKED`, so concurrent publishers get
   * disjoint rows without waiting on each other. The outer UPDATE keeps
   * `status = 'PENDING'` so the partial pending-poll index stays usable.
   * Status, retry count and `next_retry_at` are left unchanged.
   *
   * `RETURNING` order is unspecified, so the result is sorted here by
   * `nextRetryAt`, `createdAt`, `id`.
   */
  async claimBatch(
    batchSize: number,
    leaseMs: number,
    instanceId: string,
  ): Promise<OutboxClaimResult> {
    assertPositiveInt32(batchSize, 'batchSize');
    assertPositiveInt32(leaseMs, 'leaseMs');
    assertNonEmptyString(instanceId, 'instanceId');

    const rows = await this.prisma.$queryRaw<unknown[]>(Prisma.sql`
      WITH candidates AS (
        SELECT "id"
        FROM "outbox_events"
        WHERE "status" = 'PENDING'
          AND "next_retry_at" <= NOW()
          AND (
            "locked_at" IS NULL
            OR "locked_at" <= NOW() - (${leaseMs}::double precision * INTERVAL '1 millisecond')
          )
        ORDER BY "next_retry_at", "created_at", "id"
        LIMIT ${batchSize}::integer
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "outbox_events" AS e
      SET "locked_at" = NOW(),
          "locked_by" = ${instanceId}
      FROM candidates AS c
      WHERE e."id" = c."id"
        AND e."status" = 'PENDING'
      RETURNING
        e."id" AS "id",
        e."aggregate_type" AS "aggregateType",
        e."aggregate_id" AS "aggregateId",
        e."event_type" AS "eventType",
        e."event_version" AS "eventVersion",
        e."payload" AS "payload",
        e."retry_count" AS "retryCount",
        e."next_retry_at" AS "nextRetryAt",
        e."created_at" AS "createdAt",
        e."locked_at" AS "lockedAt",
        e."locked_by" AS "lockedBy"
    `);

    return rows.map(parseClaimedRow).sort(compareClaimedEvents);
  }

  /** Marks a leased event `PUBLISHED`. `false` means the lease was lost. */
  async markPublished(
    lease: OutboxLeaseOwnership,
  ): Promise<OutboxFencedUpdateResult> {
    assertLease(lease);

    const updated = await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "outbox_events"
      SET "status" = 'PUBLISHED',
          "published_at" = NOW(),
          "locked_at" = NULL,
          "locked_by" = NULL,
          "last_error" = NULL
      WHERE ${leaseCondition(lease)}
    `);
    return updated === 1;
  }

  /**
   * Keeps a leased event `PENDING` for a later attempt and releases the lease.
   * `false` means the lease was lost.
   */
  async scheduleRetry(
    lease: OutboxLeaseOwnership,
    retry: OutboxRetrySchedule,
  ): Promise<OutboxFencedUpdateResult> {
    assertLease(lease);
    assertRetryCount(retry.nextRetryCount, 'nextRetryCount');
    assertValidDate(retry.nextRetryAt, 'nextRetryAt');
    assertErrorCode(retry.errorCode);

    const updated = await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "outbox_events"
      SET "retry_count" = ${retry.nextRetryCount}::integer,
          "next_retry_at" = ${retry.nextRetryAt}::timestamptz,
          "last_error" = ${retry.errorCode},
          "locked_at" = NULL,
          "locked_by" = NULL
      WHERE ${leaseCondition(lease)}
    `);
    return updated === 1;
  }

  /**
   * Parks a leased event as `FAILED` (retry budget exhausted) and releases the
   * lease. `published_at` stays null. `false` means the lease was lost.
   */
  async markFailed(
    lease: OutboxLeaseOwnership,
    failure: OutboxFailure,
  ): Promise<OutboxFencedUpdateResult> {
    assertLease(lease);
    assertRetryCount(failure.retryCount, 'retryCount');
    assertErrorCode(failure.errorCode);

    const updated = await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "outbox_events"
      SET "status" = 'FAILED',
          "retry_count" = ${failure.retryCount}::integer,
          "last_error" = ${failure.errorCode},
          "locked_at" = NULL,
          "locked_by" = NULL
      WHERE ${leaseCondition(lease)}
    `);
    return updated === 1;
  }

  /**
   * Gives back an event that was claimed but never attempted. Retry count,
   * `next_retry_at` and `last_error` are untouched. `false` means the lease
   * was lost.
   */
  async releaseLease(
    lease: OutboxLeaseOwnership,
  ): Promise<OutboxFencedUpdateResult> {
    assertLease(lease);

    const updated = await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "outbox_events"
      SET "locked_at" = NULL,
          "locked_by" = NULL
      WHERE ${leaseCondition(lease)}
    `);
    return updated === 1;
  }
}

/**
 * The fencing predicate shared by every finalising update. `locked_at` is
 * compared with the exact value PostgreSQL returned from the claim, so an
 * event reclaimed by anyone (including the same instance) no longer matches.
 */
function leaseCondition(lease: OutboxLeaseOwnership): Prisma.Sql {
  return Prisma.sql`"id" = ${lease.id}::uuid
        AND "status" = 'PENDING'
        AND "locked_by" = ${lease.lockedBy}
        AND "locked_at" = ${lease.lockedAt}::timestamptz`;
}

function compareClaimedEvents(
  a: ClaimedOutboxEvent,
  b: ClaimedOutboxEvent,
): number {
  return (
    a.nextRetryAt.getTime() - b.nextRetryAt.getTime() ||
    a.createdAt.getTime() - b.createdAt.getTime() ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

function assertPositiveInt32(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 1 || value > INT4_MAX) {
    throw new RangeError(`${name} must be a positive integer`);
  }
}

function assertRetryCount(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0 || value > INT4_MAX) {
    throw new RangeError(`${name} must be a non-negative integer`);
  }
}

function assertNonEmptyString(value: string, name: string): void {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
}

function assertValidDate(value: Date, name: string): void {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new TypeError(`${name} must be a valid Date`);
  }
}

function assertErrorCode(value: OutboxErrorCode): void {
  if (
    !isOutboxErrorCode(value) ||
    value.length > OUTBOX_LAST_ERROR_MAX_LENGTH
  ) {
    throw new TypeError('errorCode must be an allowlisted outbox error code');
  }
}

function assertLease(lease: OutboxLeaseOwnership): void {
  if (typeof lease.id !== 'string' || !UUID_REGEX.test(lease.id)) {
    throw new TypeError('lease.id must be a UUID');
  }
  assertNonEmptyString(lease.lockedBy, 'lease.lockedBy');
  assertValidDate(lease.lockedAt, 'lease.lockedAt');
}

// ---------------------------------------------------------------------------
// Row parsing (raw query rows are `unknown` until validated)
// ---------------------------------------------------------------------------

function parseClaimedRow(row: unknown): ClaimedOutboxEvent {
  if (typeof row !== 'object' || row === null) {
    throw new TypeError('Unexpected outbox row shape');
  }
  const r: Record<string, unknown> = { ...row };

  const payload = r['payload'];
  if (!isJsonValue(payload)) {
    throw new TypeError('Unexpected outbox row payload');
  }

  return {
    id: readString(r, 'id'),
    aggregateType: readString(r, 'aggregateType'),
    aggregateId: readString(r, 'aggregateId'),
    eventType: readString(r, 'eventType'),
    eventVersion: readInt(r, 'eventVersion'),
    payload,
    retryCount: readInt(r, 'retryCount'),
    nextRetryAt: readDate(r, 'nextRetryAt'),
    createdAt: readDate(r, 'createdAt'),
    lockedAt: readDate(r, 'lockedAt'),
    lockedBy: readString(r, 'lockedBy'),
  };
}

function readString(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') {
    throw new TypeError(`Unexpected outbox row field: ${key}`);
  }
  return value;
}

function readInt(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }
  if (typeof value === 'bigint') {
    return Number(value);
  }
  throw new TypeError(`Unexpected outbox row field: ${key}`);
}

function readDate(row: Record<string, unknown>, key: string): Date {
  const value = row[key];
  const date =
    value instanceof Date
      ? value
      : typeof value === 'string'
        ? new Date(value)
        : undefined;
  if (date === undefined || Number.isNaN(date.getTime())) {
    throw new TypeError(`Unexpected outbox row field: ${key}`);
  }
  return date;
}

function isJsonValue(value: unknown): value is Prisma.JsonValue {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    (typeof value === 'object' && value !== undefined)
  );
}
