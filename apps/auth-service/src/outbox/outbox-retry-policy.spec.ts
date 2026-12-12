import {
  classifyOutboxError,
  OUTBOX_ERROR_CODES,
  OUTBOX_LAST_ERROR_MAX_LENGTH,
  OutboxPublishError,
  toLastError,
} from './outbox-error.js';
import {
  OutboxRetryPolicy,
  type OutboxRetryPolicyOptions,
} from './outbox-retry-policy.js';

const policyWith = (
  overrides: Partial<OutboxRetryPolicyOptions> = {},
  random: () => number = () => 0.5,
) =>
  new OutboxRetryPolicy({
    maxRetries: 10,
    baseDelayMs: 1000,
    maxDelayMs: 60_000,
    random,
    ...overrides,
  });

describe('OutboxRetryPolicy', () => {
  describe('delayMs (exponential backoff with equal jitter)', () => {
    // random() = 1 - epsilon is the top of the jitter range; 0 is the bottom.
    const NEAR_ONE = 1 - Number.EPSILON;

    it('doubles the raw delay for each retry', () => {
      const policy = policyWith({}, () => 0.75);

      // raw 1000, 2000, 4000, ... -> raw * 0.875; the first is clamped up to the base.
      expect([1, 2, 3, 4, 5, 6].map((n) => policy.delayMs(n))).toEqual([
        1000, 1750, 3500, 7000, 14_000, 28_000,
      ]);
    });

    it('uses half of the raw delay at the lower bound of the jitter', () => {
      const policy = policyWith({}, () => 0);

      expect([1, 2, 3, 4, 5, 6].map((n) => policy.delayMs(n))).toEqual([
        // Clamped up to the base delay for the first retry (raw 1000 / 2 = 500).
        1000,
        1000, 2000, 4000, 8000, 16_000,
      ]);
    });

    it('applies floor(raw / 2 + random * raw / 2) for a fixed random value', () => {
      const policy = policyWith({ baseDelayMs: 1000 }, () => 0.5);

      // retry 3: raw 4000 -> floor(2000 + 0.5 * 2000) = 3000
      expect(policy.delayMs(3)).toBe(3000);
      // retry 4: raw 8000 -> 6000
      expect(policy.delayMs(4)).toBe(6000);
    });

    it('floors a fractional jittered delay to a whole millisecond', () => {
      const policy = policyWith(
        { baseDelayMs: 100, maxDelayMs: 10_000 },
        () => 0.333,
      );

      // raw 100 -> 50 + 0.333 * 50 = 66.65 -> 66, clamped up to the base 100.
      expect(policy.delayMs(1)).toBe(100);
      // raw 800 -> 400 + 0.333 * 400 = 533.2 -> 533
      expect(policy.delayMs(4)).toBe(533);
      expect(Number.isInteger(policy.delayMs(4))).toBe(true);
    });

    it('caps the raw delay at the maximum delay', () => {
      const upper = policyWith({}, () => 0.75);
      const atBottom = policyWith({}, () => 0);

      // 1000 * 2^6 = 64000 > 60000, so the raw delay is capped at 60000.
      expect(upper.delayMs(7)).toBe(52_500);
      expect(atBottom.delayMs(7)).toBe(30_000);
      expect(upper.delayMs(30)).toBe(52_500);
      expect(atBottom.delayMs(30)).toBe(30_000);
      // Even an absurd retry number cannot overflow the cap.
      expect(upper.delayMs(100)).toBe(52_500);
    });

    it('never exceeds the maximum, even with a random source that returns 1', () => {
      const policy = policyWith({}, () => 1);

      for (let n = 1; n <= 100; n++) {
        expect(policy.delayMs(n)).toBeLessThanOrEqual(60_000);
      }
      expect(policy.delayMs(7)).toBe(60_000);
    });

    it('stays within [raw / 2, raw] and within [base, max] for every random value', () => {
      for (const random of [0, 0.001, 0.25, 0.5, 0.75, 0.999, NEAR_ONE]) {
        const policy = policyWith({}, () => random);

        for (let n = 1; n <= 20; n++) {
          const raw = Math.min(60_000, 1000 * 2 ** (n - 1));
          const delay = policy.delayMs(n);

          expect(delay).toBeGreaterThanOrEqual(
            Math.max(1000, Math.floor(raw / 2)),
          );
          expect(delay).toBeLessThanOrEqual(raw);
          expect(delay).toBeGreaterThanOrEqual(1000);
          expect(delay).toBeLessThanOrEqual(60_000);
        }
      }
    });

    it('is a pure function of the retry number and the random source', () => {
      const samples = [0.1, 0.9, 0.4];
      const random = vi.fn();
      for (const sample of samples) {
        random.mockReturnValueOnce(sample);
      }
      const policy = policyWith({}, random);

      const first = [2, 3, 4].map((n) => policy.delayMs(n));
      expect(random).toHaveBeenCalledTimes(3);

      // Same samples again give the same delays.
      for (const sample of samples) {
        random.mockReturnValueOnce(sample);
      }
      expect([2, 3, 4].map((n) => policy.delayMs(n))).toEqual(first);
    });

    it('produces different delays for different random values (jitter is applied)', () => {
      const low = policyWith({}, () => 0.1).delayMs(5);
      const high = policyWith({}, () => 0.9).delayMs(5);

      expect(high).toBeGreaterThan(low);
    });

    it('uses Math.random when no random source is injected', () => {
      const spy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const policy = new OutboxRetryPolicy({
        maxRetries: 5,
        baseDelayMs: 1000,
        maxDelayMs: 60_000,
      });

      expect(policy.delayMs(3)).toBe(3000);
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockRestore();
    });

    it('handles a base equal to the maximum', () => {
      const policy = policyWith(
        { baseDelayMs: 5000, maxDelayMs: 5000 },
        () => 0.3,
      );

      for (let n = 1; n <= 5; n++) {
        expect(policy.delayMs(n)).toBe(5000);
      }
    });

    it('survives a misbehaving random source', () => {
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -5, 7]) {
        const delay = policyWith({}, () => bad).delayMs(3);

        expect(Number.isInteger(delay)).toBe(true);
        expect(delay).toBeGreaterThanOrEqual(1000);
        expect(delay).toBeLessThanOrEqual(60_000);
      }
    });

    it.each([0, -1, 1.5, Number.NaN])('rejects the retry number %s', (n) => {
      expect(() => policyWith().delayMs(n)).toThrow(RangeError);
    });
  });

  describe('decide (retry exhaustion)', () => {
    it('keeps the event retryable (PENDING) below the limit', () => {
      const policy = policyWith({ maxRetries: 3 }, () => 0.5);

      const first = policy.decide(0, new OutboxPublishError('PUBLISH_NACK'));
      const second = policy.decide(1, new OutboxPublishError('PUBLISH_NACK'));

      expect(first).toEqual({
        outcome: 'retry',
        nextRetryCount: 1,
        delayMs: 1000,
        lastError: 'PUBLISH_NACK',
      });
      expect(second).toMatchObject({
        outcome: 'retry',
        nextRetryCount: 2,
        delayMs: 1500,
      });
    });

    it('exhausts the event when the next retry count reaches the limit', () => {
      const policy = policyWith({ maxRetries: 3 });

      const decision = policy.decide(
        2,
        new OutboxPublishError('PUBLISH_TIMEOUT'),
      );

      expect(decision).toEqual({
        outcome: 'exhausted',
        nextRetryCount: 3,
        lastError: 'PUBLISH_TIMEOUT',
      });
      expect(decision).not.toHaveProperty('delayMs');
    });

    it('stays exhausted for counts beyond the limit', () => {
      const policy = policyWith({ maxRetries: 3 });

      expect(policy.decide(3, new Error('x')).outcome).toBe('exhausted');
      expect(policy.decide(50, new Error('x')).outcome).toBe('exhausted');
    });

    it('allows exactly maxRetries - 1 retries', () => {
      const policy = policyWith({ maxRetries: 10 });
      let retries = 0;
      let retryCount = 0;

      for (;;) {
        const decision = policy.decide(retryCount, new Error('x'));
        retryCount = decision.nextRetryCount;
        if (decision.outcome === 'exhausted') {
          break;
        }
        retries += 1;
      }

      expect(retries).toBe(9);
      expect(retryCount).toBe(10);
    });

    it('exhausts on the first failure when maxRetries is 1', () => {
      expect(
        policyWith({ maxRetries: 1 }).decide(0, new Error('x')),
      ).toMatchObject({
        outcome: 'exhausted',
        nextRetryCount: 1,
      });
    });

    it('reports exhaustion through isExhausted', () => {
      const policy = policyWith({ maxRetries: 5 });

      expect(policy.isExhausted(4)).toBe(false);
      expect(policy.isExhausted(5)).toBe(true);
      expect(policy.isExhausted(6)).toBe(true);
    });

    it('computes the delay for the incremented retry count', () => {
      const policy = policyWith({}, () => 0.5);

      // current 2 -> next 3 -> raw 4000 -> floor(2000 + 1000) = 3000
      expect(policy.decide(2, new Error('x'))).toMatchObject({
        nextRetryCount: 3,
        delayMs: 3000,
      });
    });

    it.each([-1, 1.5, Number.NaN])(
      'rejects the current retry count %s',
      (n) => {
        expect(() => policyWith().decide(n, new Error('x'))).toThrow(
          RangeError,
        );
      },
    );
  });

  describe('construction', () => {
    it.each([
      [{ maxRetries: 0 }],
      [{ maxRetries: 1.5 }],
      [{ baseDelayMs: -1 }],
      [{ baseDelayMs: Number.NaN }],
      [{ maxDelayMs: 500, baseDelayMs: 1000 }],
      [{ maxDelayMs: Number.POSITIVE_INFINITY }],
    ])('rejects invalid options %j', (overrides) => {
      expect(() => policyWith(overrides)).toThrow(RangeError);
    });
  });
});

describe('error classification and sanitization', () => {
  const SECRET_URL = 'amqp://admin:supersecretpw@rabbit.internal:5672/vhost';
  const PG_URL = 'postgresql://libris:dbpassword@localhost:5435/user_db';
  const JWT =
    'eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiIwMTkyZjVhMCJ9.c2lnbmF0dXJlLXNlY3JldA';
  const PROFILE_TEXT = 'DistinctiveBio98765 reader@example.com';

  const leakyMessage = `connect failed ${SECRET_URL} / ${PG_URL} / Bearer ${JWT} / ${PROFILE_TEXT}`;
  const FORBIDDEN =
    /supersecretpw|admin|amqp|postgres|dbpassword|bearer|eyJ|DistinctiveBio|example\.com|rabbit\.internal|vhost|\bat\b.*\(|stack/i;

  const policy = policyWith();

  describe('classifyOutboxError', () => {
    it.each(OUTBOX_ERROR_CODES)(
      'keeps the allowlisted code %s of an OutboxPublishError',
      (code) => {
        expect(classifyOutboxError(new OutboxPublishError(code))).toBe(code);
      },
    );

    it.each([
      ['ECONNREFUSED'],
      ['ECONNRESET'],
      ['ECONNABORTED'],
      ['EPIPE'],
      ['ETIMEDOUT'],
      ['EHOSTUNREACH'],
      ['ENETUNREACH'],
      ['ENOTFOUND'],
      ['EAI_AGAIN'],
    ])('classifies the Node.js error code %s as a lost connection', (code) => {
      expect(
        classifyOutboxError(Object.assign(new Error(leakyMessage), { code })),
      ).toBe('BROKER_CONNECTION_LOST');
    });

    it('classifies amqplib IllegalOperationError (closed channel) by its name', () => {
      const error = new Error(leakyMessage);
      error.name = 'IllegalOperationError';

      expect(classifyOutboxError(error)).toBe('BROKER_CHANNEL_CLOSED');
    });

    it.each([
      [320, 'BROKER_CONNECTION_LOST'],
      [501, 'BROKER_CONNECTION_LOST'],
      [504, 'BROKER_CONNECTION_LOST'],
      [541, 'BROKER_CONNECTION_LOST'],
      [404, 'BROKER_CHANNEL_CLOSED'],
      [406, 'BROKER_CHANNEL_CLOSED'],
      [403, 'BROKER_CHANNEL_CLOSED'],
      [200, 'PUBLISH_FAILED'],
    ])('classifies the AMQP reply code %s as %s', (code, expected) => {
      expect(
        classifyOutboxError(Object.assign(new Error(leakyMessage), { code })),
      ).toBe(expected);
    });

    it('does not parse the message text: a message that merely names a class is unclassified', () => {
      for (const message of [
        'message nacked',
        'channel closed',
        'timeout',
        'ECONNREFUSED',
        'PUBLISH_NACK',
        'BROKER_BLOCKED',
      ]) {
        expect(classifyOutboxError(new Error(message))).toBe('PUBLISH_FAILED');
      }
    });

    it('ignores a plain error that fakes an allowlisted code string', () => {
      expect(
        classifyOutboxError(
          Object.assign(new Error('x'), { code: 'PUBLISH_NACK' }),
        ),
      ).toBe('PUBLISH_FAILED');
    });

    it('never trusts a tampered OutboxPublishError code', () => {
      const error = new OutboxPublishError('PUBLISH_NACK');
      (error as { code: string }).code = SECRET_URL;

      expect(classifyOutboxError(error)).toBe('PUBLISH_FAILED');
    });

    it.each([
      ['a string', leakyMessage],
      ['a number', 42],
      ['null', null],
      ['undefined', undefined],
      ['a plain object', { message: leakyMessage }],
      ['an array', [leakyMessage]],
    ])('classifies %s as PUBLISH_FAILED', (_label, thrown) => {
      expect(classifyOutboxError(thrown)).toBe('PUBLISH_FAILED');
    });
  });

  describe('sanitizeError / toLastError', () => {
    it('stores only the fixed code for an error whose message holds URLs, credentials and tokens', () => {
      const error = new Error(leakyMessage);

      expect(policy.sanitizeError(error)).toBe('PUBLISH_FAILED');
      expect(toLastError(error)).toBe('PUBLISH_FAILED');
    });

    it('does not leak a URL, credentials or a JWT/bearer token from any error shape', () => {
      const withStack = new Error(leakyMessage);
      withStack.stack = `Error: ${leakyMessage}\n    at connect (/app/secret/path.js:1:1)`;
      const withCause = new Error('outer', { cause: new Error(leakyMessage) });
      const withProps = Object.assign(new Error('x'), {
        url: SECRET_URL,
        authorization: `Bearer ${JWT}`,
        payload: { bio: PROFILE_TEXT },
        code: 'ECONNREFUSED',
      });
      const publishError = new OutboxPublishError('PUBLISH_NACK');

      for (const thrown of [
        new Error(leakyMessage),
        withStack,
        withCause,
        withProps,
        publishError,
        leakyMessage,
        { message: leakyMessage, stack: withStack.stack },
        Object.assign(new Error(leakyMessage), { code: 320 }),
        Object.assign(new Error(leakyMessage), {
          name: 'IllegalOperationError',
        }),
      ]) {
        const stored = policy.sanitizeError(thrown);

        expect(stored).not.toMatch(FORBIDDEN);
        expect(stored).toMatch(/^[A-Z_]+$/);
        expect(OUTBOX_ERROR_CODES as readonly string[]).toContain(stored);
        expect(stored.length).toBeLessThanOrEqual(OUTBOX_LAST_ERROR_MAX_LENGTH);
      }
    });

    it('does not echo profile content or a raw stack trace', () => {
      const error = new Error(`bio=${PROFILE_TEXT}`);
      error.stack = `Error: bio=${PROFILE_TEXT}\n    at Object.<anonymous> (/srv/app/dist/main.js:10:5)`;

      const stored = policy.sanitizeError(error);

      expect(stored).not.toContain('DistinctiveBio98765');
      expect(stored).not.toContain('reader@example.com');
      expect(stored).not.toContain('\n');
      expect(stored).not.toContain('/srv/app');
      expect(stored).not.toContain('at ');
    });

    it('keeps every allowlisted code within the length bound', () => {
      for (const code of OUTBOX_ERROR_CODES) {
        expect(code.length).toBeLessThanOrEqual(OUTBOX_LAST_ERROR_MAX_LENGTH);
        expect(toLastError(new OutboxPublishError(code))).toBe(code);
      }
    });

    it('the decision carries the sanitized value, never the raw error', () => {
      const decision = policy.decide(0, new Error(leakyMessage));

      expect(JSON.stringify(decision)).not.toMatch(FORBIDDEN);
      expect(decision.lastError).toBe('PUBLISH_FAILED');
    });

    it('an exhausted decision is sanitized too', () => {
      const decision = policyWith({ maxRetries: 1 }).decide(
        0,
        Object.assign(new Error(leakyMessage), { code: 'ECONNRESET' }),
      );

      expect(decision).toEqual({
        outcome: 'exhausted',
        nextRetryCount: 1,
        lastError: 'BROKER_CONNECTION_LOST',
      });
    });
  });

  describe('OutboxPublishError', () => {
    it('has a fixed, safe message and carries no cause', () => {
      const error = new OutboxPublishError('BROKER_BLOCKED');

      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe('OutboxPublishError');
      expect(error.message).toBe('BROKER_BLOCKED');
      expect(error.cause).toBeUndefined();
    });
  });
});
