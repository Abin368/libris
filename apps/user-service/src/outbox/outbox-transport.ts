import type { ClaimedOutboxEvent } from './outbox-repository.types.js';

/**
 * The parts of a claimed outbox event the broker transport needs. It is a
 * subset of `ClaimedOutboxEvent` (lease fields are deliberately excluded), so
 * the transport cannot depend on, or touch, the lease or the database.
 */
export type OutboxTransportEvent = Pick<
  ClaimedOutboxEvent,
  | 'id'
  | 'aggregateType'
  | 'aggregateId'
  | 'eventType'
  | 'eventVersion'
  | 'payload'
  | 'createdAt'
>;

/**
 * Narrow broker contract used by the outbox publisher orchestrator.
 *
 * The transport only moves one event to the broker. It owns no timers, loops
 * or retry schedule, and never reads or writes PostgreSQL: deciding when to
 * (re)connect, which events to publish, and how to record the outcome belongs
 * to the caller.
 *
 * Failures are always `OutboxPublishError` instances carrying one allowlisted
 * `OutboxErrorCode`; nothing else (messages, URLs, payloads) leaves the
 * transport.
 */
export interface OutboxTransport {
  /**
   * Establishes the connection, the confirm channel and the durable topic
   * exchange. Resolves once the transport can publish.
   *
   * Idempotent: it resolves immediately when already connected and shares one
   * attempt between concurrent callers, so it never opens duplicate
   * connections or channels. It does not retry; on failure it rejects with
   * `OutboxPublishError('BROKER_CONNECTION_LOST')` and may simply be called
   * again after the caller's own backoff.
   */
  connect(): Promise<void>;

  /**
   * Publishes one event and resolves only after the broker has confirmed it
   * (publisher confirm). A resolved promise means the broker accepted the
   * message, not that any consumer received or processed it.
   *
   * Rejects with `OutboxPublishError` when the publish is not confirmed:
   * - `PUBLISH_NACK`: the broker explicitly refused the message.
   * - `PUBLISH_TIMEOUT`: no confirm in time. This is *inconclusive*: the broker
   *   may still have accepted the message, so a retry can deliver it twice
   *   (at-least-once publishing).
   * - `BROKER_CHANNEL_CLOSED` / `BROKER_CONNECTION_LOST`: the channel or
   *   connection is (or went) down.
   * - `BROKER_BLOCKED`: the broker is blocking publishers.
   * - `PUBLISH_FAILED`: the event could not be encoded or sent.
   *
   * Calls are processed one at a time, in call order.
   */
  publish(event: OutboxTransportEvent): Promise<void>;

  /** Whether a connection and confirm channel are currently usable. */
  isConnected(): boolean;

  /**
   * Closes the channel and connection. Idempotent, never rejects, and safe to
   * call when never connected or when connecting only partly succeeded. The
   * transport may be connected again afterwards.
   */
  close(): Promise<void>;
}

/** Injection token for the `OutboxTransport` implementation. */
export const OUTBOX_TRANSPORT = Symbol('OUTBOX_TRANSPORT');
