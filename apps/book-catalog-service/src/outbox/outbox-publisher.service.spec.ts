import { Logger } from '@nestjs/common';

import { OutboxPublishError } from './outbox-error.js';
import type { OutboxErrorCode } from './outbox-error.js';
import type { OutboxPublisherSettings } from './outbox-publisher.settings.js';
import { OutboxPublisherService } from './outbox-publisher.service.js';
import type { OutboxRepository } from './outbox-repository.js';
import type { ClaimedOutboxEvent } from './outbox-repository.types.js';
import { OutboxRetryPolicy } from './outbox-retry-policy.js';
import type { OutboxTransport } from './outbox-transport.js';

const DB_URL = 'postgresql://dbuser:dbsecretpw@db.internal:5435/user_db';
const AMQP_URL = 'amqp://rabbituser:supersecretpw@rabbit.internal:5672';
const PAYLOAD_SECRET = 'ada-lovelace-private-name';

const SETTINGS = {
  enabled: true,
  exchange: 'libris.events',
  pollIntervalMs: 1000,
  batchSize: 3,
  leaseMs: 30_000,
  maxRetries: 3,
  retryBaseDelayMs: 1000,
  retryMaxDelayMs: 60_000,
  connectTimeoutMs: 5000,
  publishTimeoutMs: 5000,
  reconnectBaseDelayMs: 1000,
  reconnectMaxDelayMs: 8000,
  shutdownTimeoutMs: 3000,
  heartbeatSec: 30,
  instanceId: 'book-catalog-service:test-host:1:abc',
};

const claimed = (
  n: number,
  overrides: Partial<ClaimedOutboxEvent> = {},
): ClaimedOutboxEvent => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  lockedBy: SETTINGS.instanceId,
  lockedAt: new Date('2026-01-01T00:00:00.000Z'),
  aggregateType: 'UserProfile',
  aggregateId: '5f8d0d55-7c2e-4a43-9d5e-0a3d7a1f2b10',
  eventType: 'UserProfileUpdated.v1',
  eventVersion: 1,
  payload: { displayName: PAYLOAD_SECRET },
  retryCount: 0,
  nextRetryAt: new Date('2026-01-01T00:00:00.000Z'),
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

/** Lets chained promise callbacks and queued microtasks run. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 100; i += 1) {
    await Promise.resolve();
  }
};

const advance = async (ms: number): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
};

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

const deferred = <T = void>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('OutboxPublisherService', () => {
  let state: { connected: boolean };
  let transport: {
    connect: ReturnType<typeof vi.fn>;
    publish: ReturnType<typeof vi.fn>;
    isConnected: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
  let repository: {
    claimBatch: ReturnType<typeof vi.fn>;
    markPublished: ReturnType<typeof vi.fn>;
    scheduleRetry: ReturnType<typeof vi.fn>;
    markFailed: ReturnType<typeof vi.fn>;
    releaseLease: ReturnType<typeof vi.fn>;
  };
  let logged: unknown[][];
  let services: OutboxPublisherService[];

  const create = (overrides: Partial<typeof SETTINGS> = {}) => {
    const settings = { ...SETTINGS, ...overrides };
    const service = new OutboxPublisherService(
      settings as unknown as OutboxPublisherSettings,
      repository as unknown as OutboxRepository,
      new OutboxRetryPolicy({
        maxRetries: settings.maxRetries,
        baseDelayMs: settings.retryBaseDelayMs,
        maxDelayMs: settings.retryMaxDelayMs,
        random: () => 0.5,
      }),
      transport as unknown as OutboxTransport,
    );
    services.push(service);
    return service;
  };

  /** Starts the service and runs its first cycle. */
  const start = async (overrides: Partial<typeof SETTINGS> = {}) => {
    const service = create(overrides);
    service.onApplicationBootstrap();
    await advance(0);
    return service;
  };

  const claimOnce = (...events: ClaimedOutboxEvent[]) => {
    repository.claimBatch.mockResolvedValueOnce(events);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));

    services = [];
    state = { connected: false };
    transport = {
      connect: vi.fn(async () => {
        state.connected = true;
      }),
      publish: vi.fn(async () => undefined),
      isConnected: vi.fn(() => state.connected),
      close: vi.fn(async () => {
        state.connected = false;
      }),
    };
    repository = {
      claimBatch: vi.fn().mockResolvedValue([]),
      markPublished: vi.fn().mockResolvedValue(true),
      scheduleRetry: vi.fn().mockResolvedValue(true),
      markFailed: vi.fn().mockResolvedValue(true),
      releaseLease: vi.fn().mockResolvedValue(true),
    };

    logged = [];
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation(
        (...args: unknown[]) => {
          logged.push(args);
        },
      );
    }
  });

  afterEach(async () => {
    // Stop every loop so no timer leaks into the next test.
    // Shutdown is bounded by timers, so let them run for tests that left a
    // publish or query hanging on purpose.
    const stopping = Promise.all(services.map((s) => s.onModuleDestroy()));
    await vi.advanceTimersByTimeAsync(SETTINGS.shutdownTimeoutMs + 1000);
    await stopping;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('when disabled', () => {
    it('does not connect, claim, query or start any timer', async () => {
      const service = create({ enabled: false });

      service.onApplicationBootstrap();
      await advance(120_000);

      expect(vi.getTimerCount()).toBe(0);
      expect(transport.connect).not.toHaveBeenCalled();
      expect(transport.isConnected).not.toHaveBeenCalled();
      for (const method of Object.values(repository)) {
        expect(method).not.toHaveBeenCalled();
      }

      await service.beforeApplicationShutdown();
      await service.onModuleDestroy();
      expect(transport.close).not.toHaveBeenCalled();
    });
  });

  describe('startup', () => {
    it('returns from bootstrap before connecting', async () => {
      const service = create();

      const result = service.onApplicationBootstrap();

      expect(result).toBeUndefined();
      expect(transport.connect).not.toHaveBeenCalled();
      expect(repository.claimBatch).not.toHaveBeenCalled();

      await advance(0);
      expect(transport.connect).toHaveBeenCalledTimes(1);
    });

    it('does not block bootstrap, or crash, when the broker is unavailable', async () => {
      transport.connect.mockRejectedValue(
        new OutboxPublishError('BROKER_CONNECTION_LOST'),
      );
      const service = create();

      expect(() => service.onApplicationBootstrap()).not.toThrow();
      await advance(0);

      expect(repository.claimBatch).not.toHaveBeenCalled();
    });

    it('starts only once however often bootstrap runs', async () => {
      const service = create();

      service.onApplicationBootstrap();
      service.onApplicationBootstrap();
      await advance(0);

      expect(transport.connect).toHaveBeenCalledTimes(1);
    });

    it('starts polling after a successful connection, with the configured settings', async () => {
      await start();

      expect(transport.connect).toHaveBeenCalledTimes(1);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);
      expect(repository.claimBatch).toHaveBeenCalledWith(
        3,
        30_000,
        SETTINGS.instanceId,
      );

      await advance(999);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);
      await advance(1);
      expect(repository.claimBatch).toHaveBeenCalledTimes(2);
      await advance(1000);
      expect(repository.claimBatch).toHaveBeenCalledTimes(3);
      // Connected once, not on every poll.
      expect(transport.connect).toHaveBeenCalledTimes(1);
    });
  });

  describe('publishing', () => {
    it('marks a confirmed event as published', async () => {
      const event = claimed(1);
      claimOnce(event);

      await start();

      expect(transport.publish).toHaveBeenCalledWith(event);
      expect(repository.markPublished).toHaveBeenCalledTimes(1);
      expect(repository.markPublished).toHaveBeenCalledWith(event);
      expect(repository.scheduleRetry).not.toHaveBeenCalled();
      expect(repository.markFailed).not.toHaveBeenCalled();
    });

    it('publishes the events of a batch one at a time, in order', async () => {
      const [e1, e2, e3] = [claimed(1), claimed(2), claimed(3)];
      claimOnce(e1, e2, e3);
      const first = deferred();
      transport.publish.mockImplementationOnce(() => first.promise);

      await start();

      expect(transport.publish).toHaveBeenCalledTimes(1);
      expect(repository.markPublished).not.toHaveBeenCalled();

      first.resolve();
      await flush();

      expect(transport.publish.mock.calls.map(([e]) => e)).toEqual([
        e1,
        e2,
        e3,
      ]);
      expect(repository.markPublished.mock.calls.map(([e]) => e)).toEqual([
        e1,
        e2,
        e3,
      ]);
    });

    it('schedules a retry when the broker nacks the message', async () => {
      const event = claimed(1, { retryCount: 0 });
      claimOnce(event);
      transport.publish.mockRejectedValueOnce(
        new OutboxPublishError('PUBLISH_NACK'),
      );

      await start();

      expect(repository.markPublished).not.toHaveBeenCalled();
      expect(repository.scheduleRetry).toHaveBeenCalledTimes(1);
      expect(repository.scheduleRetry).toHaveBeenCalledWith(event, {
        nextRetryCount: 1,
        nextRetryAt: new Date(Date.now() + 1000),
        errorCode: 'PUBLISH_NACK',
      });
      expect(repository.markFailed).not.toHaveBeenCalled();
    });

    it('carries on with the rest of the batch after a nack', async () => {
      claimOnce(claimed(1), claimed(2));
      transport.publish.mockRejectedValueOnce(
        new OutboxPublishError('PUBLISH_NACK'),
      );

      await start();

      expect(transport.publish).toHaveBeenCalledTimes(2);
      expect(repository.markPublished).toHaveBeenCalledWith(claimed(2));
    });

    it('marks an event failed once its retry budget is used up', async () => {
      const event = claimed(1, { retryCount: 2 });
      claimOnce(event);
      transport.publish.mockRejectedValueOnce(
        new OutboxPublishError('PUBLISH_NACK'),
      );

      await start();

      expect(repository.markFailed).toHaveBeenCalledTimes(1);
      expect(repository.markFailed).toHaveBeenCalledWith(event, {
        retryCount: 3,
        errorCode: 'PUBLISH_NACK',
      });
      expect(repository.scheduleRetry).not.toHaveBeenCalled();
    });

    it('schedules a retry after a publish timeout and stops queuing behind a hung broker', async () => {
      const [e1, e2, e3] = [claimed(1), claimed(2), claimed(3)];
      claimOnce(e1, e2, e3);
      transport.publish.mockRejectedValueOnce(
        new OutboxPublishError('PUBLISH_TIMEOUT'),
      );

      await start();

      expect(repository.scheduleRetry).toHaveBeenCalledWith(
        e1,
        expect.objectContaining({
          nextRetryCount: 1,
          errorCode: 'PUBLISH_TIMEOUT',
        }),
      );
      expect(transport.publish).toHaveBeenCalledTimes(1);
      expect(repository.releaseLease.mock.calls.map(([e]) => e)).toEqual([
        e2,
        e3,
      ]);
      // The transport is still connected, so this is not a reconnect.
      expect(transport.connect).toHaveBeenCalledTimes(1);
      await advance(999);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);
      await advance(1);
      expect(repository.claimBatch).toHaveBeenCalledTimes(2);
    });

    it('reduces an unrecognised publish error to PUBLISH_FAILED', async () => {
      claimOnce(claimed(1));
      transport.publish.mockRejectedValueOnce(
        new Error(`boom ${AMQP_URL} ${PAYLOAD_SECRET}`),
      );

      await start();

      expect(repository.scheduleRetry).toHaveBeenCalledWith(
        claimed(1),
        expect.objectContaining({ errorCode: 'PUBLISH_FAILED' }),
      );
    });

    it('keeps unroutable events PENDING with max backoff and continues the batch', async () => {
      const unbound = claimed(1, {
        eventType: 'CoverIssueReported.v1',
        aggregateType: 'CoverIssueReport',
      });
      const routed = claimed(2, { eventType: 'BookCoverUpdated.v1' });
      claimOnce(unbound, routed);
      transport.publish
        .mockRejectedValueOnce(new OutboxPublishError('ROUTING_NO_ROUTE'))
        .mockResolvedValueOnce(undefined);

      await start();

      expect(repository.markPublished).toHaveBeenCalledWith(routed);
      expect(repository.markPublished).not.toHaveBeenCalledWith(unbound);
      expect(repository.markFailed).not.toHaveBeenCalled();
      expect(repository.scheduleRetry).toHaveBeenCalledWith(
        unbound,
        expect.objectContaining({
          nextRetryCount: 0,
          errorCode: 'ROUTING_NO_ROUTE',
          nextRetryAt: expect.any(Date),
        }),
      );
      const retryArg = repository.scheduleRetry.mock.calls[0]?.[1] as {
        nextRetryAt: Date;
      };
      expect(retryArg.nextRetryAt.getTime()).toBe(
        Date.now() + SETTINGS.retryMaxDelayMs,
      );
    });
  });

  describe('broker failure during a batch', () => {
    const failWith = (code: OutboxErrorCode, disconnect = true) => {
      transport.publish.mockImplementationOnce(async () => {
        if (disconnect) {
          state.connected = false;
        }
        throw new OutboxPublishError(code);
      });
    };

    it('retries the attempted event and releases the unattempted ones without retry increments', async () => {
      const [e1, e2, e3] = [claimed(1), claimed(2), claimed(3)];
      claimOnce(e1, e2, e3);
      transport.publish.mockResolvedValueOnce(undefined);
      failWith('BROKER_CONNECTION_LOST');

      await start();

      expect(transport.publish).toHaveBeenCalledTimes(2);
      expect(repository.markPublished).toHaveBeenCalledWith(e1);
      expect(repository.scheduleRetry).toHaveBeenCalledTimes(1);
      expect(repository.scheduleRetry).toHaveBeenCalledWith(
        e2,
        expect.objectContaining({
          nextRetryCount: 1,
          errorCode: 'BROKER_CONNECTION_LOST',
        }),
      );
      expect(repository.releaseLease).toHaveBeenCalledTimes(1);
      expect(repository.releaseLease).toHaveBeenCalledWith(e3);
      expect(repository.markFailed).not.toHaveBeenCalled();
    });

    it.each<OutboxErrorCode>([
      'BROKER_CONNECTION_LOST',
      'BROKER_CHANNEL_CLOSED',
      'BROKER_BLOCKED',
    ])('stops the batch on %s', async (code) => {
      claimOnce(claimed(1), claimed(2), claimed(3));
      failWith(code, code !== 'BROKER_BLOCKED');

      await start();

      expect(transport.publish).toHaveBeenCalledTimes(1);
      expect(repository.scheduleRetry).toHaveBeenCalledTimes(1);
      expect(repository.releaseLease).toHaveBeenCalledTimes(2);
    });

    it('does not claim another batch while the broker is unavailable', async () => {
      claimOnce(claimed(1));
      failWith('BROKER_CONNECTION_LOST');
      transport.connect.mockRejectedValue(
        new OutboxPublishError('BROKER_CONNECTION_LOST'),
      );
      // First connect (startup) succeeds; later ones fail.
      transport.connect.mockImplementationOnce(async () => {
        state.connected = true;
      });

      await start();
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);

      await advance(120_000);

      expect(transport.connect.mock.calls.length).toBeGreaterThan(2);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);
    });

    it('waits out the reconnect delay, then reconnects and resumes claiming', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(1);
      claimOnce(claimed(1));
      failWith('BROKER_CONNECTION_LOST');

      await start();
      expect(transport.connect).toHaveBeenCalledTimes(1);

      await advance(999);
      expect(transport.connect).toHaveBeenCalledTimes(1);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);

      await advance(1);
      expect(transport.connect).toHaveBeenCalledTimes(2);
      expect(repository.claimBatch).toHaveBeenCalledTimes(2);
    });

    it('also reconnects after the broker blocks, though the transport still reports connected', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(1);
      claimOnce(claimed(1));
      failWith('BROKER_BLOCKED', false);

      await start();
      expect(state.connected).toBe(true);

      await advance(999);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);
      await advance(1);

      expect(transport.connect).toHaveBeenCalledTimes(2);
      expect(repository.claimBatch).toHaveBeenCalledTimes(2);
    });
  });

  describe('reconnect backoff', () => {
    /** Time at which each connect() was attempted, relative to the first. */
    const connectGaps = async (attempts: number, totalMs: number) => {
      const times: number[] = [];
      transport.connect.mockImplementation(async () => {
        times.push(Date.now());
        throw new OutboxPublishError('BROKER_CONNECTION_LOST');
      });
      const service = create();
      service.onApplicationBootstrap();
      await advance(totalMs);
      expect(times.length).toBeGreaterThanOrEqual(attempts);
      return times.slice(1, attempts).map((t, i) => t - (times[i] ?? 0));
    };

    it('grows exponentially up to the maximum (upper end of the jitter)', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(1);

      // base 1000, max 8000
      expect(await connectGaps(7, 60_000)).toEqual([
        1000, 2000, 4000, 8000, 8000, 8000,
      ]);
    });

    it('is jittered down to half of the delay at the lower end', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);

      // Half of the raw delay, but never below the base delay.
      expect(await connectGaps(7, 60_000)).toEqual([
        1000, 1000, 2000, 4000, 4000, 4000,
      ]);
    });

    it('keeps every delay within the jitter bounds with a random source', async () => {
      const gaps = await connectGaps(10, 120_000);

      gaps.forEach((gap, index) => {
        const raw = Math.min(8000, 1000 * 2 ** index);
        expect(gap).toBeGreaterThanOrEqual(Math.max(1000, Math.floor(raw / 2)));
        expect(gap).toBeLessThanOrEqual(raw);
      });
    });

    it('never makes two connection attempts at once', async () => {
      const pending = deferred();
      transport.connect.mockReturnValue(pending.promise);
      const service = create();
      service.onApplicationBootstrap();

      await advance(60_000);

      expect(transport.connect).toHaveBeenCalledTimes(1);
      pending.reject(new OutboxPublishError('BROKER_CONNECTION_LOST'));
    });

    it('resets the backoff after a successful connection', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(1);
      const times: number[] = [];
      transport.connect.mockImplementation(async () => {
        times.push(Date.now());
        if (times.length <= 3) {
          throw new OutboxPublishError('BROKER_CONNECTION_LOST');
        }
        state.connected = true;
      });
      claimOnce(claimed(1));
      transport.publish.mockImplementationOnce(async () => {
        state.connected = false;
        throw new OutboxPublishError('BROKER_CONNECTION_LOST');
      });

      const service = create();
      service.onApplicationBootstrap();
      // Attempts at 0, +1000, +2000 (+3000 total) fail; the 4th, at +4000, succeeds.
      await advance(7000);
      expect(times).toHaveLength(4);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);
      const lastConnect = times[3] ?? 0;

      // The publish failed right after that connection: the next attempt is
      // one *base* delay later, not the 8 s the earlier failures had reached.
      await advance(lastConnect + 1000 - Date.now() - 1);
      expect(times).toHaveLength(4);
      await advance(1);
      expect(times).toHaveLength(5);
      expect((times[4] ?? 0) - lastConnect).toBe(1000);
    });
  });

  describe('polling', () => {
    it('never runs two cycles at once', async () => {
      const claim = deferred<ClaimedOutboxEvent[]>();
      repository.claimBatch.mockReturnValueOnce(claim.promise);
      create().onApplicationBootstrap();

      await advance(60_000);

      expect(repository.claimBatch).toHaveBeenCalledTimes(1);

      claim.resolve([]);
      await flush();
      await advance(1000);
      expect(repository.claimBatch).toHaveBeenCalledTimes(2);
    });

    it('does not claim another batch while the current one is being published', async () => {
      claimOnce(claimed(1), claimed(2), claimed(3));
      const slow = deferred();
      transport.publish.mockImplementationOnce(() => slow.promise);

      await start();
      await advance(60_000);

      expect(repository.claimBatch).toHaveBeenCalledTimes(1);

      slow.resolve();
      await flush();
    });

    it('polls again immediately after a full batch', async () => {
      claimOnce(claimed(1), claimed(2), claimed(3));

      await start();
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);

      // Immediately: a 0 ms timer, far below the 1000 ms poll interval.
      await advance(1);
      expect(repository.claimBatch).toHaveBeenCalledTimes(2);
    });

    it('waits for the poll interval after a partial batch', async () => {
      claimOnce(claimed(1), claimed(2));

      await start();
      await advance(998);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);

      await advance(2);
      expect(repository.claimBatch).toHaveBeenCalledTimes(2);
    });

    it('waits for the poll interval when nothing is due', async () => {
      await start();

      await advance(999);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);
      await advance(1);
      expect(repository.claimBatch).toHaveBeenCalledTimes(2);
    });

    it('releases events it has no time left to attempt before the lease could expire', async () => {
      const [e1, e2, e3] = [claimed(1), claimed(2), claimed(3)];
      claimOnce(e1, e2, e3);
      transport.publish.mockImplementationOnce(async () => {
        // Eats the lease: 30 s lease, 5 s publish timeout.
        await new Promise((resolve) => setTimeout(resolve, 26_000));
      });

      await start();
      await advance(26_000);

      expect(repository.markPublished).toHaveBeenCalledWith(e1);
      expect(transport.publish).toHaveBeenCalledTimes(1);
      expect(repository.releaseLease.mock.calls.map(([e]) => e)).toEqual([
        e2,
        e3,
      ]);
    });
  });

  describe('lost leases', () => {
    it('does not touch an event again after a fenced markPublished returns false', async () => {
      const [e1, e2] = [claimed(1), claimed(2)];
      claimOnce(e1, e2);
      repository.markPublished.mockResolvedValueOnce(false);

      await start();

      expect(repository.markPublished).toHaveBeenCalledTimes(2);
      expect(repository.markPublished.mock.calls.map(([e]) => e)).toEqual([
        e1,
        e2,
      ]);
      expect(repository.scheduleRetry).not.toHaveBeenCalled();
      expect(repository.markFailed).not.toHaveBeenCalled();
      expect(repository.releaseLease).not.toHaveBeenCalled();
      expect(
        logged.some(
          ([message]) =>
            String(message).includes(e1.id) &&
            String(message).includes('markPublished') &&
            String(message).includes('Lost the lease'),
        ),
      ).toBe(true);
    });

    it('does not retry a stale lease after scheduleRetry returns false', async () => {
      claimOnce(claimed(1));
      transport.publish.mockRejectedValueOnce(
        new OutboxPublishError('PUBLISH_NACK'),
      );
      repository.scheduleRetry.mockResolvedValueOnce(false);

      await start();

      expect(repository.scheduleRetry).toHaveBeenCalledTimes(1);
      expect(repository.markFailed).not.toHaveBeenCalled();
      expect(repository.markPublished).not.toHaveBeenCalled();
    });

    it('treats a fenced markFailed returning false as a lost lease', async () => {
      claimOnce(claimed(1, { retryCount: 2 }));
      transport.publish.mockRejectedValueOnce(
        new OutboxPublishError('PUBLISH_NACK'),
      );
      repository.markFailed.mockResolvedValueOnce(false);

      await start();

      expect(repository.markFailed).toHaveBeenCalledTimes(1);
      expect(
        logged.some(([message]) => String(message).includes('markFailed')),
      ).toBe(true);
    });

    it('carries on releasing the rest when one release returns false', async () => {
      claimOnce(claimed(1), claimed(2), claimed(3));
      transport.publish.mockRejectedValueOnce(
        new OutboxPublishError('PUBLISH_TIMEOUT'),
      );
      repository.releaseLease.mockResolvedValueOnce(false);

      await start();

      expect(repository.releaseLease).toHaveBeenCalledTimes(2);
    });
  });

  describe('database errors', () => {
    const dbError = () =>
      Object.assign(new Error(`connect failed ${DB_URL}`), {
        name: 'PrismaClientInitializationError',
      });

    it('does not count a failed markPublished as a publish failure', async () => {
      claimOnce(claimed(1), claimed(2));
      repository.markPublished.mockRejectedValueOnce(dbError());

      await start();

      expect(repository.scheduleRetry).not.toHaveBeenCalled();
      expect(repository.markFailed).not.toHaveBeenCalled();
      // The batch stops and the leases are left to expire.
      expect(transport.publish).toHaveBeenCalledTimes(1);
      expect(repository.releaseLease).not.toHaveBeenCalled();
      // PostgreSQL trouble is not a broker problem: no reconnect.
      expect(transport.connect).toHaveBeenCalledTimes(1);
    });

    it('does not count a failed scheduleRetry or markFailed against the event', async () => {
      claimOnce(claimed(1, { retryCount: 2 }), claimed(2));
      transport.publish.mockRejectedValueOnce(
        new OutboxPublishError('PUBLISH_NACK'),
      );
      repository.markFailed.mockRejectedValueOnce(dbError());

      await start();

      expect(repository.scheduleRetry).not.toHaveBeenCalled();
      expect(transport.publish).toHaveBeenCalledTimes(1);
      expect(transport.connect).toHaveBeenCalledTimes(1);
    });

    it('backs off, and does not reconnect, when claiming fails', async () => {
      repository.claimBatch.mockRejectedValue(dbError());

      await start();

      expect(transport.publish).not.toHaveBeenCalled();
      expect(repository.scheduleRetry).not.toHaveBeenCalled();
      expect(repository.markFailed).not.toHaveBeenCalled();

      await advance(60_000);
      expect(repository.claimBatch.mock.calls.length).toBeGreaterThan(1);
      expect(transport.connect).toHaveBeenCalledTimes(1);
    });

    it('stops releasing leases once the database keeps failing', async () => {
      claimOnce(claimed(1), claimed(2), claimed(3));
      transport.publish.mockRejectedValueOnce(
        new OutboxPublishError('PUBLISH_TIMEOUT'),
      );
      repository.releaseLease.mockRejectedValue(dbError());

      await start();

      expect(repository.releaseLease).toHaveBeenCalledTimes(1);
    });

    it('keeps polling after a database failure', async () => {
      repository.claimBatch.mockRejectedValueOnce(dbError());
      claimOnce(claimed(1));

      await start();
      await advance(1000);

      expect(repository.markPublished).toHaveBeenCalledWith(claimed(1));
    });
  });

  describe('shutdown', () => {
    it('stops polling and reconnecting timers', async () => {
      await start();
      expect(vi.getTimerCount()).toBe(1);

      await services[0]?.onModuleDestroy();
      expect(vi.getTimerCount()).toBe(0);

      await advance(60_000);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);
      expect(transport.close).toHaveBeenCalledTimes(1);
    });

    it('stops the reconnect timer', async () => {
      transport.connect.mockRejectedValue(
        new OutboxPublishError('BROKER_CONNECTION_LOST'),
      );
      const service = await start();
      const attempts = transport.connect.mock.calls.length;

      await service.beforeApplicationShutdown();
      await advance(120_000);

      expect(transport.connect).toHaveBeenCalledTimes(attempts);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('lets the in-flight event finish, releases the unattempted ones and closes the transport', async () => {
      const [e1, e2, e3] = [claimed(1), claimed(2), claimed(3)];
      claimOnce(e1, e2, e3);
      const inFlight = deferred();
      transport.publish.mockImplementationOnce(() => inFlight.promise);
      const service = await start();

      let stopped = false;
      const stopping = service.beforeApplicationShutdown().then(() => {
        stopped = true;
      });
      await flush();

      expect(stopped).toBe(false);
      expect(transport.close).not.toHaveBeenCalled();
      expect(repository.releaseLease).not.toHaveBeenCalled();

      inFlight.resolve();
      await stopping;

      expect(repository.markPublished).toHaveBeenCalledWith(e1);
      expect(transport.publish).toHaveBeenCalledTimes(1);
      expect(repository.releaseLease.mock.calls.map(([e]) => e)).toEqual([
        e2,
        e3,
      ]);
      expect(repository.scheduleRetry).not.toHaveBeenCalled();
      expect(transport.close).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('does not claim new work once shutdown has begun', async () => {
      const claim = deferred<ClaimedOutboxEvent[]>();
      repository.claimBatch.mockReturnValueOnce(claim.promise);
      const service = create();
      service.onApplicationBootstrap();
      await advance(0);

      const stopping = service.onModuleDestroy();
      claim.resolve([claimed(1), claimed(2)]);
      await stopping;

      // Claimed during shutdown, so given straight back and never published.
      expect(transport.publish).not.toHaveBeenCalled();
      expect(repository.releaseLease).toHaveBeenCalledTimes(2);
      expect(repository.claimBatch).toHaveBeenCalledTimes(1);
    });

    it('aborts a connection attempt in progress', async () => {
      const connecting = deferred();
      transport.connect.mockReturnValue(connecting.promise);
      transport.close.mockImplementation(async () => {
        connecting.reject(new OutboxPublishError('BROKER_CONNECTION_LOST'));
      });
      const service = create();
      service.onApplicationBootstrap();
      await advance(0);

      await service.onModuleDestroy();

      expect(transport.close).toHaveBeenCalled();
      expect(repository.claimBatch).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('is idempotent across both hooks and repeated calls', async () => {
      const service = await start();

      await Promise.all([
        service.beforeApplicationShutdown(),
        service.onModuleDestroy(),
        service.onModuleDestroy(),
      ]);
      await service.beforeApplicationShutdown();

      expect(transport.close).toHaveBeenCalledTimes(1);
    });

    it('is safe when it was never started', async () => {
      const service = create();

      await expect(service.onModuleDestroy()).resolves.toBeUndefined();
      expect(transport.close).not.toHaveBeenCalled();
    });

    it('is bounded by the shutdown timeout when a publish never finishes', async () => {
      claimOnce(claimed(1), claimed(2));
      transport.publish.mockImplementationOnce(
        () => new Promise(() => undefined),
      );
      const service = await start({ shutdownTimeoutMs: 3000 });

      let stopped = false;
      const stopping = service.onModuleDestroy().then(() => {
        stopped = true;
      });
      await advance(2999);
      expect(stopped).toBe(false);

      await advance(1);
      await stopping;

      expect(stopped).toBe(true);
      // The transport is closed regardless, which also frees the stuck publish.
      expect(transport.close).toHaveBeenCalledTimes(1);
    });

    it('is bounded when closing the transport hangs', async () => {
      transport.close.mockReturnValue(new Promise(() => undefined));
      const service = await start({ shutdownTimeoutMs: 3000 });

      let stopped = false;
      const stopping = service.onModuleDestroy().then(() => {
        stopped = true;
      });
      await advance(2999);
      expect(stopped).toBe(false);

      await advance(1);
      await stopping;
      expect(stopped).toBe(true);
    });

    it('is bounded when the database hangs while releasing leases', async () => {
      claimOnce(claimed(1), claimed(2));
      const inFlight = deferred();
      transport.publish.mockImplementationOnce(() => inFlight.promise);
      repository.releaseLease.mockReturnValue(new Promise(() => undefined));
      const service = await start({ shutdownTimeoutMs: 3000 });

      const stopping = service.onModuleDestroy();
      inFlight.resolve();
      await advance(3000);
      await stopping;

      expect(transport.close).toHaveBeenCalledTimes(1);
    });
  });

  describe('logging', () => {
    it('never logs credentials, URLs, payload data or raw errors', async () => {
      // Batch 1: a generic publish error, then a database error on finalise.
      // Then a failing claim, then a batch hit by a connection reset.
      repository.claimBatch
        .mockResolvedValueOnce([claimed(1), claimed(2)])
        .mockRejectedValueOnce(new Error(`claim failed ${DB_URL}`))
        .mockResolvedValueOnce([claimed(3)]);
      transport.publish
        .mockRejectedValueOnce(
          new Error(`broker error ${AMQP_URL} ${PAYLOAD_SECRET}`),
        )
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(
          Object.assign(new Error(`reset ${AMQP_URL}`), {
            code: 'ECONNRESET',
            stack: `stack-trace ${AMQP_URL}`,
          }),
        );
      repository.markPublished.mockRejectedValueOnce(
        Object.assign(new Error(`db down ${DB_URL}`), {
          stack: `stack-trace ${DB_URL}`,
        }),
      );
      transport.connect
        .mockRejectedValueOnce(
          Object.assign(new Error(`ECONNREFUSED ${AMQP_URL}`), {
            code: 'ECONNREFUSED',
          }),
        )
        .mockImplementation(async () => {
          state.connected = true;
        });

      create().onApplicationBootstrap();
      await advance(120_000);

      expect(logged.length).toBeGreaterThan(0);
      const everything = JSON.stringify(logged);
      for (const secret of [
        'dbuser',
        'dbsecretpw',
        'rabbituser',
        'supersecretpw',
        'db.internal',
        'rabbit.internal',
        DB_URL,
        AMQP_URL,
        PAYLOAD_SECRET,
        'stack-trace',
        'broker error',
        'db down',
        'claim failed',
        'ECONNREFUSED',
      ]) {
        expect(everything).not.toContain(secret);
      }
    });

    it('logs only the event ID and a safe status for a published event', async () => {
      claimOnce(claimed(1));

      await start();

      const messages = logged.map(([message]) => String(message));
      expect(messages).toContain(`Published outbox event ${claimed(1).id}`);
      expect(JSON.stringify(logged)).not.toContain(PAYLOAD_SECRET);
    });
  });
});
