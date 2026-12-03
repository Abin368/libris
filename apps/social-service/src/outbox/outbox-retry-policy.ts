import { toLastError } from './outbox-error.js';

export interface OutboxRetryPolicyOptions {
  /** Failed attempts after which an event is parked as `FAILED` (`OUTBOX_MAX_RETRIES`). */
  readonly maxRetries: number;
  /** Delay before the first retry, and the lower bound of every delay (ms). */
  readonly baseDelayMs: number;
  /** Upper bound of every delay (ms). */
  readonly maxDelayMs: number;
  /** Source of randomness in [0, 1). Injectable so tests are deterministic. */
  readonly random?: () => number;
}

/** The event should be retried as `PENDING`, no earlier than `delayMs` from now. */
export interface OutboxRetryDecision {
  readonly outcome: 'retry';
  readonly nextRetryCount: number;
  readonly delayMs: number;
  /** Safe value for `last_error`. */
  readonly lastError: string;
}

/** The retry budget is used up; the event should become `FAILED`. */
export interface OutboxExhaustedDecision {
  readonly outcome: 'exhausted';
  readonly nextRetryCount: number;
  /** Safe value for `last_error`. */
  readonly lastError: string;
}

export type OutboxFailureDecision =
  | OutboxRetryDecision
  | OutboxExhaustedDecision;

/**
 * Pure retry and error-sanitization policy for the outbox publisher. It does
 * no I/O and touches no database: it only decides what should happen to an
 * event after a failed publish attempt.
 */
export class OutboxRetryPolicy {
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly random: () => number;

  constructor(options: OutboxRetryPolicyOptions) {
    const { maxRetries, baseDelayMs, maxDelayMs } = options;
    if (!Number.isInteger(maxRetries) || maxRetries < 1) {
      throw new RangeError('maxRetries must be an integer of at least 1');
    }
    if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0) {
      throw new RangeError('baseDelayMs must be a non-negative number');
    }
    if (!Number.isFinite(maxDelayMs) || maxDelayMs < baseDelayMs) {
      throw new RangeError('maxDelayMs must not be below baseDelayMs');
    }
    this.maxRetries = maxRetries;
    this.baseDelayMs = baseDelayMs;
    this.maxDelayMs = maxDelayMs;
    this.random = options.random ?? Math.random;
  }

  /** Whether an event that has failed `nextRetryCount` times is out of retries. */
  isExhausted(nextRetryCount: number): boolean {
    return nextRetryCount >= this.maxRetries;
  }

  /**
   * Backoff before retry number `nextRetryCount` (1 for the first retry).
   *
   * `raw = min(max, base * 2^(n - 1))`, then equal jitter
   * `floor(raw / 2 + random * raw / 2)`, clamped to `[base, max]`. The jittered
   * delay therefore lies between half of the raw delay and the raw delay.
   */
  delayMs(nextRetryCount: number): number {
    if (!Number.isInteger(nextRetryCount) || nextRetryCount < 1) {
      throw new RangeError('nextRetryCount must be an integer of at least 1');
    }

    const raw = Math.min(
      this.maxDelayMs,
      this.baseDelayMs * 2 ** (nextRetryCount - 1),
    );
    const sample = this.random();
    // A misbehaving random source must not produce NaN or an out-of-range delay.
    const fraction = Number.isFinite(sample)
      ? Math.min(1, Math.max(0, sample))
      : 0;
    const jittered = Math.floor(raw / 2 + (fraction * raw) / 2);

    return Math.min(this.maxDelayMs, Math.max(this.baseDelayMs, jittered));
  }

  /**
   * Decides what happens to an event after a failed publish attempt.
   *
   * @param currentRetryCount the event's `retry_count` before this failure.
   * @param error anything that was thrown; only its allowlisted class is used.
   */
  decide(currentRetryCount: number, error: unknown): OutboxFailureDecision {
    if (!Number.isInteger(currentRetryCount) || currentRetryCount < 0) {
      throw new RangeError('currentRetryCount must be a non-negative integer');
    }

    const nextRetryCount = currentRetryCount + 1;
    const lastError = this.sanitizeError(error);

    if (this.isExhausted(nextRetryCount)) {
      return { outcome: 'exhausted', nextRetryCount, lastError };
    }
    return {
      outcome: 'retry',
      nextRetryCount,
      delayMs: this.delayMs(nextRetryCount),
      lastError,
    };
  }

  /**
   * The bounded, allowlisted diagnostic for `last_error` and logs: one of the
   * fixed codes in `OUTBOX_ERROR_CODES`, never any part of the error's message,
   * stack, cause or properties.
   */
  sanitizeError(error: unknown): string {
    return toLastError(error);
  }
}