/**
 * Allowlisted failure classes for outbox publishing.
 *
 * Only these fixed strings may ever be stored in `outbox_events.last_error` or
 * logged for a failed publish attempt. Raw error messages, stacks, broker or
 * database URLs, tokens and event contents are never used, because they can
 * contain credentials or profile data.
 */
export const OUTBOX_ERROR_CODES = [
  /** The broker negatively acknowledged (nacked) the message. */
  'PUBLISH_NACK',
  /** No publisher confirm arrived within `OUTBOX_PUBLISH_TIMEOUT_MS`. */
  'PUBLISH_TIMEOUT',
  /** The AMQP channel closed or was not usable. */
  'BROKER_CHANNEL_CLOSED',
  /** The connection to the broker was lost, refused or could not be made. */
  'BROKER_CONNECTION_LOST',
  /** The broker blocked publishers (memory or disk alarm). */
  'BROKER_BLOCKED',
  /**
   * The broker returned the message (mandatory publish with no queue bound
   * for the routing key). The event must not be marked PUBLISHED.
   */
  'ROUTING_NO_ROUTE',
  /** Any other publish failure. */
  'PUBLISH_FAILED',
] as const;

export type OutboxErrorCode = (typeof OUTBOX_ERROR_CODES)[number];

/** Upper bound for a stored diagnostic; every allowlisted code is far shorter. */
export const OUTBOX_LAST_ERROR_MAX_LENGTH = 64;

const ERROR_CODE_SET: ReadonlySet<string> = new Set(OUTBOX_ERROR_CODES);

export const isOutboxErrorCode = (value: unknown): value is OutboxErrorCode =>
  typeof value === 'string' && ERROR_CODE_SET.has(value);

/**
 * The error the broker transport throws for a failed publish. It carries only
 * an allowlisted code: its message is that code and it deliberately keeps no
 * `cause`, so the underlying (possibly sensitive) error cannot travel with it.
 */
export class OutboxPublishError extends Error {
  readonly code: OutboxErrorCode;

  constructor(code: OutboxErrorCode) {
    super(code);
    this.name = 'OutboxPublishError';
    this.code = code;
  }
}

// Node.js socket / DNS error codes that mean "could not reach or lost the broker".
const NETWORK_ERROR_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ECONNABORTED',
  'EPIPE',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
]);

// AMQP reply codes (numeric `code` on amqplib close errors). 320 and the 5xx
// codes close the whole connection; the 3xx/4xx codes close only the channel.
const AMQP_CONNECTION_FORCED = 320;
const AMQP_CHANNEL_REPLY_CODES: ReadonlySet<number> = new Set([
  311, 312, 313, 403, 404, 405, 406,
]);

/**
 * Maps any thrown value to an allowlisted code.
 *
 * Classification looks only at structured properties (our own error class,
 * Node.js `code` strings, amqplib's `IllegalOperationError` name and numeric
 * AMQP reply codes) and never parses `message` or `stack` text. Anything it
 * does not recognise is `PUBLISH_FAILED`.
 */
export function classifyOutboxError(error: unknown): OutboxErrorCode {
  if (error instanceof OutboxPublishError) {
    // Re-checked so a subclass or mutated instance cannot smuggle in free text.
    return isOutboxErrorCode(error.code) ? error.code : 'PUBLISH_FAILED';
  }
  if (typeof error !== 'object' || error === null) {
    return 'PUBLISH_FAILED';
  }

  const { code, name } = error as { code?: unknown; name?: unknown };

  if (typeof code === 'string') {
    if (NETWORK_ERROR_CODES.has(code)) {
      return 'BROKER_CONNECTION_LOST';
    }
  } else if (typeof code === 'number') {
    if (code === AMQP_CONNECTION_FORCED || code >= 500) {
      return 'BROKER_CONNECTION_LOST';
    }
    if (AMQP_CHANNEL_REPLY_CODES.has(code)) {
      return 'BROKER_CHANNEL_CLOSED';
    }
  }

  // amqplib throws this when a closed channel or connection is used.
  if (name === 'IllegalOperationError') {
    return 'BROKER_CHANNEL_CLOSED';
  }

  return 'PUBLISH_FAILED';
}

/**
 * The only string ever stored as `last_error` (and logged) for a failure: the
 * allowlisted code itself, bounded in length.
 */
export function toLastError(error: unknown): string {
  return classifyOutboxError(error).slice(0, OUTBOX_LAST_ERROR_MAX_LENGTH);
}
