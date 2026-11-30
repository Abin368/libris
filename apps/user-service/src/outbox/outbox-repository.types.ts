import type { Prisma } from '../generated/prisma/client.js';
import type { OutboxErrorCode } from './outbox-error.js';

/**
 * Proof that a publisher instance holds the lease on an outbox event.
 *
 * `lockedAt` is the exact value PostgreSQL stored and returned from
 * `claimBatch`; it is never produced by the application. A finalising update
 * only matches while both `lockedBy` and `lockedAt` are unchanged, so a stale
 * worker (even the same process after its lease expired and was reclaimed)
 * cannot modify an event that has since been claimed again.
 */
export interface OutboxLeaseOwnership {
  readonly id: string;
  readonly lockedBy: string;
  readonly lockedAt: Date;
}

/** An event leased to this publisher, with everything needed to publish and finalise it. */
export interface ClaimedOutboxEvent extends OutboxLeaseOwnership {
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly eventType: string;
  readonly eventVersion: number;
  readonly payload: Prisma.JsonValue;
  /** `retry_count` before the current attempt. */
  readonly retryCount: number;
  readonly nextRetryAt: Date;
  readonly createdAt: Date;
}

/** Events claimed by one `claimBatch` call, oldest due first; empty when nothing is due. */
export type OutboxClaimResult = readonly ClaimedOutboxEvent[];

/**
 * Result of a lease-fenced update: `true` when exactly one row was updated,
 * `false` when the lease was lost (stale worker) or the event no longer exists.
 */
export type OutboxFencedUpdateResult = boolean;

/** What `scheduleRetry` records. Delay calculation belongs to `OutboxRetryPolicy`. */
export interface OutboxRetrySchedule {
  readonly nextRetryCount: number;
  readonly nextRetryAt: Date;
  readonly errorCode: OutboxErrorCode;
}

/** What `markFailed` records when the retry budget is exhausted. */
export interface OutboxFailure {
  readonly retryCount: number;
  readonly errorCode: OutboxErrorCode;
}
