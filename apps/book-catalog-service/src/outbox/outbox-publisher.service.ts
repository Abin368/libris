import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  BeforeApplicationShutdown,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';

import { classifyOutboxError, OutboxPublishError } from './outbox-error.js';
import type { OutboxErrorCode } from './outbox-error.js';
import { OutboxPublisherSettings } from './outbox-publisher.settings.js';
import { OutboxRepository } from './outbox-repository.js';
import type {
  ClaimedOutboxEvent,
  OutboxClaimResult,
  OutboxFencedUpdateResult,
} from './outbox-repository.types.js';
import { OutboxRetryPolicy } from './outbox-retry-policy.js';
import { OUTBOX_TRANSPORT } from './outbox-transport.js';
import type { OutboxTransport } from './outbox-transport.js';

/** What happened to one event; decides whether the batch carries on. */
type EventOutcome = 'continue' | 'broker-down' | 'timeout' | 'database-error';

/** How a batch ended. */
type BatchOutcome = EventOutcome | 'completed';

/** The repository operations that finalise a claimed event. */
type FinaliseOperation =
  'markPublished' | 'scheduleRetry' | 'markFailed' | 'releaseLease';

// The broker (not the event) is the problem: stop the batch and reconnect.
const BROKER_DOWN_CODES: ReadonlySet<OutboxErrorCode> = new Set([
  'BROKER_CONNECTION_LOST',
  'BROKER_CHANNEL_CLOSED',
  'BROKER_BLOCKED',
]);

/**
 * The background outbox publisher: the single loop that moves `PENDING`
 * outbox events to RabbitMQ.
 *
 * One cycle at a time (a self-scheduling `setTimeout`, never `setInterval`):
 * make sure the broker is connected, claim a batch under a lease, publish its
 * events one by one waiting for each publisher confirm, and finalise each with
 * a lease-fenced repository update. It reuses `OutboxRepository` (all SQL),
 * `OutboxRetryPolicy` (all retry and error-sanitising decisions) and
 * `OutboxTransport` (all broker I/O); it adds only the orchestration.
 *
 * Delivery is at-least-once: a publish timeout or a failed finalisation can
 * leave an event that RabbitMQ already accepted marked `PENDING`, so it is
 * published again later. Consumers must deduplicate on `messageId`.
 *
 * Failures are kept apart. A *publish* failure counts against the event's retry
 * budget. A *database* failure never does: the lease is left to expire and
 * claiming backs off. A *broker* failure (connection lost, channel closed,
 * broker blocked) stops the batch, gives the untouched events back, and waits
 * out a reconnect backoff before claiming anything again.
 *
 * Shutdown logic lives in one idempotent routine run by both `onModuleDestroy`
 * and `beforeApplicationShutdown`. Nest runs every module's `onModuleDestroy`
 * (including `PrismaService`'s `$disconnect`) before any
 * `beforeApplicationShutdown`, so draining only in the latter would finalise
 * events after Prisma disconnected. `onModuleDestroy` of a dependent module
 * completes before its dependencies' hooks start, so it is the hook that
 * actually does the work, while `beforeApplicationShutdown` is a safe repeat.
 *
 * Nothing is logged except event IDs, operation names and allowlisted codes.
 */
@Injectable()
export class OutboxPublisherService
  implements OnApplicationBootstrap, OnModuleDestroy, BeforeApplicationShutdown
{
  private readonly logger = new Logger(OutboxPublisherService.name);

  /**
   * Reconnect and database backoff reuse the existing retry-delay maths
   * (exponential with jitter) with the reconnect settings as its bounds.
   */
  private readonly backoff: OutboxRetryPolicy;

  #started = false;
  #running = false;
  #timer: NodeJS.Timeout | undefined;
  /** The cycle in progress, if any; never rejects. */
  #cycle: Promise<void> | undefined;
  #connecting = false;
  #shutdown: Promise<void> | undefined;

  #reconnectAttempt = 0;
  #databaseFailures = 0;
  /** A broker failure happened; reconnect before claiming again. */
  #brokerFault = false;

  constructor(
    @Inject(OutboxPublisherSettings)
    private readonly settings: OutboxPublisherSettings,
    @Inject(OutboxRepository) private readonly repository: OutboxRepository,
    @Inject(OutboxRetryPolicy) private readonly retryPolicy: OutboxRetryPolicy,
    @Inject(OUTBOX_TRANSPORT) private readonly transport: OutboxTransport,
  ) {
    this.backoff = new OutboxRetryPolicy({
      maxRetries: 1,
      baseDelayMs: settings.reconnectBaseDelayMs,
      maxDelayMs: settings.reconnectMaxDelayMs,
    });
  }

  // --- lifecycle ----------------------------------------------------------

  /**
   * Starts the loop when enabled. Returns immediately: the first cycle (and so
   * the first connection attempt) runs on a timer, so bootstrap never waits
   * for RabbitMQ or PostgreSQL. When disabled it does nothing at all: no
   * timer, no connection, no query.
   */
  onApplicationBootstrap(): void {
    if (!this.settings.enabled || this.#started) {
      return;
    }
    this.#started = true;
    this.#running = true;
    this.logger.log('Outbox publisher starting');
    this.#schedule(0);
  }

  async onModuleDestroy(): Promise<void> {
    await this.#stop();
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.#stop();
  }

  /** Idempotent; every caller gets the same result. */
  #stop(): Promise<void> {
    this.#shutdown ??= this.#shutDown();
    return this.#shutdown;
  }

  async #shutDown(): Promise<void> {
    if (!this.#started) {
      return;
    }
    this.#running = false;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.logger.log('Outbox publisher stopping');

    // One bound for everything: neither RabbitMQ nor PostgreSQL can hold
    // shutdown for longer than OUTBOX_SHUTDOWN_TIMEOUT_MS.
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.settings.shutdownTimeoutMs);
    });

    try {
      if (this.#connecting) {
        // Abort a connection attempt instead of waiting for its timeout.
        await Promise.race([this.#closeTransport(), deadline]);
      }
      // The cycle sees `#running === false`, finishes the event it is on
      // (publish and finalise) and releases the ones it never attempted.
      if (this.#cycle) {
        await Promise.race([this.#cycle, deadline]);
      }
      await Promise.race([this.#closeTransport(), deadline]);
    } finally {
      clearTimeout(timer);
    }
    this.logger.log('Outbox publisher stopped');
  }

  async #closeTransport(): Promise<void> {
    try {
      await this.transport.close();
    } catch {
      // close() should not reject; if it does there is nothing left to do.
    }
  }

  // --- scheduling ---------------------------------------------------------

  /** Arms the one timer for the next cycle. Never overlaps: a cycle arms the next only when it ends. */
  #schedule(delayMs: number): void {
    if (!this.#running) {
      return;
    }
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#cycle = this.#tick().finally(() => {
        this.#cycle = undefined;
      });
    }, delayMs);
  }

  /** One cycle. Never rejects: whatever happens, the next cycle is scheduled. */
  async #tick(): Promise<void> {
    let delayMs: number;
    try {
      delayMs = await this.#runCycle();
    } catch (error) {
      // Not a publish or database failure we know of; back off like a database failure.
      this.logger.error(
        `Unexpected outbox publisher error (${safeErrorName(error)})`,
      );
      delayMs = this.#databaseDelayMs();
    }
    this.#schedule(delayMs);
  }

  /** Runs one cycle and returns how long to wait before the next one. */
  async #runCycle(): Promise<number> {
    if (this.#brokerFault || !this.transport.isConnected()) {
      if (!(await this.#connect())) {
        return this.#reconnectDelayMs();
      }
    }
    if (!this.#running) {
      return 0;
    }

    const claimStartedAt = Date.now();
    let events: OutboxClaimResult;
    try {
      events = await this.repository.claimBatch(
        this.settings.batchSize,
        this.settings.leaseMs,
        this.settings.instanceId,
      );
    } catch (error) {
      this.#logDatabaseFailure('claimBatch', error);
      return this.#databaseDelayMs();
    }

    if (events.length === 0) {
      this.#databaseFailures = 0;
      return this.settings.pollIntervalMs;
    }

    const outcome = await this.#processBatch(events, claimStartedAt);

    switch (outcome) {
      case 'broker-down':
        this.#databaseFailures = 0;
        this.#brokerFault = true;
        this.#reconnectAttempt += 1;
        return this.#reconnectDelayMs();
      case 'database-error':
        return this.#databaseDelayMs();
      case 'timeout':
        this.#databaseFailures = 0;
        return this.settings.pollIntervalMs;
      default:
        this.#databaseFailures = 0;
        // A full batch means more is probably due: go again straight away.
        return events.length >= this.settings.batchSize
          ? 0
          : this.settings.pollIntervalMs;
    }
  }

  // --- connection ---------------------------------------------------------

  /** Connects the transport once; `true` when it is ready to publish. */
  async #connect(): Promise<boolean> {
    const wasConnected = this.transport.isConnected();
    this.#connecting = true;
    try {
      await this.transport.connect();
    } catch (error) {
      if (this.#running) {
        this.#reconnectAttempt += 1;
        this.logger.warn(
          `RabbitMQ connection attempt failed (${classifyOutboxError(error)})`,
        );
      }
      return false;
    } finally {
      this.#connecting = false;
    }

    if (!this.transport.isConnected()) {
      this.#reconnectAttempt += 1;
      return false;
    }
    if (!wasConnected) {
      this.logger.log('Connected to RabbitMQ');
    }
    this.#brokerFault = false;
    this.#reconnectAttempt = 0;
    return true;
  }

  #reconnectDelayMs(): number {
    return this.backoff.delayMs(Math.max(1, this.#reconnectAttempt));
  }

  /** Backoff after a database failure, never shorter than the poll interval. */
  #databaseDelayMs(): number {
    this.#databaseFailures += 1;
    return Math.max(
      this.settings.pollIntervalMs,
      this.backoff.delayMs(this.#databaseFailures),
    );
  }

  // --- batch processing ---------------------------------------------------

  async #processBatch(
    events: OutboxClaimResult,
    claimStartedAt: number,
  ): Promise<BatchOutcome> {
    const { leaseMs, publishTimeoutMs } = this.settings;
    // Stop starting new publishes while there is still room for one to finish
    // before the lease can expire; measured from before the claim, so it errs
    // on the safe side.
    const lastSafeStart =
      claimStartedAt + leaseMs - Math.min(publishTimeoutMs, leaseMs / 2);

    let outcome: BatchOutcome = 'completed';
    let attempted = 0;
    while (attempted < events.length) {
      if (!this.#running || Date.now() >= lastSafeStart) {
        break;
      }
      const event = events[attempted];
      attempted += 1;

      const result = await this.#processEvent(event);
      if (result !== 'continue') {
        outcome = result;
        break;
      }
    }

    // After a database failure the database is the thing in doubt, so leave
    // the rest to lease expiry instead of hammering it.
    if (attempted < events.length && outcome !== 'database-error') {
      await this.#releaseUnattempted(events.slice(attempted));
    }
    return outcome;
  }

  async #processEvent(event: ClaimedOutboxEvent): Promise<EventOutcome> {
    let failure: OutboxErrorCode | undefined;
    try {
      await this.transport.publish(event);
    } catch (error) {
      // Reduced to an allowlisted code immediately; the error goes no further.
      failure = classifyOutboxError(error);
    }

    if (failure === undefined) {
      const result = await this.#finalise(event, 'markPublished', () =>
        this.repository.markPublished(event),
      );
      if (result === 'done') {
        this.logger.debug(`Published outbox event ${event.id}`);
      }
      return result === 'error' ? 'database-error' : 'continue';
    }

    const code: OutboxErrorCode = failure;

    // Unroutable mandatory publishes must never become PUBLISHED. For keys with
    // no consumer yet (e.g. CoverIssueReported.v1), keep the row PENDING with
    // max backoff and without consuming the retry budget so later bindings can
    // still deliver it, while other events in the batch continue.
    if (code === 'ROUTING_NO_ROUTE') {
      const delayMs = this.settings.retryMaxDelayMs;
      const result = await this.#finalise(event, 'scheduleRetry', () =>
        this.repository.scheduleRetry(event, {
          nextRetryCount: event.retryCount,
          nextRetryAt: new Date(Date.now() + delayMs),
          errorCode: code,
        }),
      );
      if (result === 'done') {
        this.logger.warn(
          `Publishing outbox event ${event.id} unroutable (ROUTING_NO_ROUTE); retry in ${delayMs} ms`,
        );
      }
      return result === 'error' ? 'database-error' : 'continue';
    }

    const decision = this.retryPolicy.decide(
      event.retryCount,
      new OutboxPublishError(code),
    );
    let result: FinaliseResult;
    if (decision.outcome === 'retry') {
      result = await this.#finalise(event, 'scheduleRetry', () =>
        this.repository.scheduleRetry(event, {
          nextRetryCount: decision.nextRetryCount,
          nextRetryAt: new Date(Date.now() + decision.delayMs),
          errorCode: code,
        }),
      );
      if (result === 'done') {
        this.logger.warn(
          `Publishing outbox event ${event.id} failed (${code}); retry ${decision.nextRetryCount} in ${decision.delayMs} ms`,
        );
      }
    } else {
      result = await this.#finalise(event, 'markFailed', () =>
        this.repository.markFailed(event, {
          retryCount: decision.nextRetryCount,
          errorCode: code,
        }),
      );
      if (result === 'done') {
        this.logger.error(
          `Outbox event ${event.id} marked FAILED after ${decision.nextRetryCount} attempts (${code})`,
        );
      }
    }

    if (result === 'error') {
      return 'database-error';
    }
    if (BROKER_DOWN_CODES.has(code)) {
      return 'broker-down';
    }
    // A timeout is ambiguous (the broker may have accepted the message). The
    // event is retried, but more publishes are not queued behind a hung
    // broker. A nack or encoding failure concerns this event only.
    return code === 'PUBLISH_TIMEOUT' ? 'timeout' : 'continue';
  }

  /**
   * Runs one lease-fenced repository update. A `false` result means the lease
   * is gone, so this publisher must not touch the event again; a throw is a
   * database failure, which is never counted against the event.
   */
  async #finalise(
    event: ClaimedOutboxEvent,
    operation: FinaliseOperation,
    run: () => Promise<OutboxFencedUpdateResult>,
  ): Promise<FinaliseResult> {
    try {
      if (await run()) {
        return 'done';
      }
    } catch (error) {
      this.#logDatabaseFailure(operation, error, event.id);
      return 'error';
    }
    this.logger.warn(
      `Lost the lease on outbox event ${event.id} during ${operation}`,
    );
    return 'lost';
  }

  /** Gives back events claimed but never attempted; retry counts are untouched. */
  async #releaseUnattempted(events: readonly ClaimedOutboxEvent[]) {
    for (const event of events) {
      const result = await this.#finalise(event, 'releaseLease', () =>
        this.repository.releaseLease(event),
      );
      if (result === 'error') {
        // The database is failing; the remaining leases will simply expire.
        return;
      }
    }
  }

  #logDatabaseFailure(
    operation: string,
    error: unknown,
    eventId?: string,
  ): void {
    const target = eventId ? ` for outbox event ${eventId}` : '';
    this.logger.error(
      `Database error during ${operation}${target} (${safeErrorName(error)})`,
    );
  }
}

type FinaliseResult = 'done' | 'lost' | 'error';

/** An error's class name when it is a plain identifier; never its message or stack. */
function safeErrorName(error: unknown): string {
  const name =
    typeof error === 'object' && error !== null
      ? (error as { name?: unknown }).name
      : undefined;
  return typeof name === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(name)
    ? name
    : 'UnknownError';
}
