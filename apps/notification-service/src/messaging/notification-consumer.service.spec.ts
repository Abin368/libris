import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  COVER_ISSUE_REPORTED_ROUTING_KEY,
  NOTIFICATION_CONSUMER_ROUTING_KEYS,
  PermanentEventError,
  READING_STARTED_ROUTING_KEY,
  TransientEventError,
} from '../events/notification-events.js';
import {
  ORIGINAL_ROUTING_KEY_HEADER,
  NotificationConsumerService,
  reconnectDelayMs,
  resolveDispatchRoutingKey,
} from './notification-consumer.service.js';

vi.mock('amqplib', () => ({ connect: vi.fn() }));

import { connect } from 'amqplib';

const connectMock = vi.mocked(connect);

const BASE_SETTINGS = {
  enabled: true,
  rabbitUrl: 'amqp://localhost',
  exchange: 'libris.events',
  heartbeat: 60,
  queue: 'notification-service.notifications',
  dlq: 'notification-service.notifications.dlq',
  prefetch: 10,
  maxRetries: 2,
  reconnectBaseDelayMs: 100,
  reconnectMaxDelayMs: 400,
  shutdownTimeoutMs: 1_000,
};

describe('NotificationConsumerService', () => {
  const settings = { ...BASE_SETTINGS };

  const delivery = {
    handleDomainEvent: vi.fn(),
  };

  const channel = {
    ack: vi.fn(),
    nack: vi.fn(),
    sendToQueue: vi.fn(),
  };

  let service: NotificationConsumerService;

  beforeEach(() => {
    vi.clearAllMocks();
    channel.ack.mockReset();
    channel.nack.mockReset();
    channel.sendToQueue.mockReset();
    // Happy-path confirm: accept into buffer and positively confirm.
    channel.sendToQueue.mockImplementation(
      (
        _queue: string,
        _content: Buffer,
        _options: unknown,
        callback?: (err: Error | null) => void,
      ) => {
        callback?.(null);
        return true;
      },
    );
    service = new NotificationConsumerService(
      settings as never,
      delivery as never,
    );
    service.enableForTests();
    (service as unknown as { channel: typeof channel }).channel = channel;
  });

  function coverContent(overrides: Record<string, unknown> = {}) {
    return {
      eventId: '0192f5a0-0000-7000-8000-000000000099',
      eventType: COVER_ISSUE_REPORTED_ROUTING_KEY,
      eventVersion: 1,
      occurredAt: '2026-03-26T12:00:00.000Z',
      producer: 'book-catalog-service',
      aggregateType: 'CoverIssueReport',
      aggregateId: '0192f5a0-0000-7000-8000-000000000010',
      userId: '0192f5a0-0000-7000-8000-000000000001',
      bookId: '0192f5a0-0000-7000-8000-000000000003',
      reportId: '0192f5a0-0000-7000-8000-000000000010',
      issueType: 'MISSING',
      bookTitle: null,
      ...overrides,
    };
  }

  function message(overrides: {
    routingKey?: string;
    content?: object;
    headers?: Record<string, unknown>;
    type?: string;
    messageId?: string;
  } = {}) {
    const contentBody =
      overrides.content ??
      (overrides.routingKey === COVER_ISSUE_REPORTED_ROUTING_KEY ||
      overrides.headers?.[ORIGINAL_ROUTING_KEY_HEADER] ===
        COVER_ISSUE_REPORTED_ROUTING_KEY
        ? coverContent()
        : {
            eventId: '0192f5a0-0000-7000-8000-000000000099',
            eventType: READING_STARTED_ROUTING_KEY,
            eventVersion: 1,
            occurredAt: '2026-03-26T12:00:00.000Z',
            producer: 'reading-service',
            aggregateType: 'LibraryEntry',
            aggregateId: 'entry',
            userId: '0192f5a0-0000-7000-8000-000000000001',
            bookId: '0192f5a0-0000-7000-8000-000000000003',
          });
    const content = Buffer.from(JSON.stringify(contentBody));
    return {
      content,
      fields: {
        routingKey: overrides.routingKey ?? READING_STARTED_ROUTING_KEY,
      },
      properties: {
        messageId:
          overrides.messageId ?? '0192f5a0-0000-7000-8000-000000000099',
        type: overrides.type,
        contentType: 'application/json',
        appId: 'book-catalog-service',
        timestamp: 1_700_000_000,
        headers: overrides.headers ?? {},
      },
    };
  }

  it('acks after successful processing', async () => {
    delivery.handleDomainEvent.mockResolvedValue(undefined);
    await service.onMessage(message() as never);
    expect(channel.ack).toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('dead-letters permanent failures', async () => {
    delivery.handleDomainEvent.mockRejectedValue(
      new PermanentEventError('bad'),
    );
    await service.onMessage(message() as never);
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('acks the original only after a confirmed retry publish', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new Error('db down'));
    const order: string[] = [];
    channel.sendToQueue.mockImplementation(
      (
        _queue: string,
        _content: Buffer,
        _options: unknown,
        callback?: (err: Error | null) => void,
      ) => {
        order.push('publish');
        callback?.(null);
        order.push('confirm');
        return true;
      },
    );
    channel.ack.mockImplementation(() => {
      order.push('ack');
    });

    await service.onMessage(message() as never);

    expect(channel.sendToQueue).toHaveBeenCalledWith(
      settings.queue,
      expect.any(Buffer),
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-retry-count': 1,
          [ORIGINAL_ROUTING_KEY_HEADER]: READING_STARTED_ROUTING_KEY,
        }),
      }),
      expect.any(Function),
    );
    expect(channel.ack).toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
    expect(order).toEqual(['publish', 'confirm', 'ack']);
  });

  it('dead-letters after max retries', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new Error('db down'));
    await service.onMessage(
      message({ headers: { 'x-retry-count': 2 } }) as never,
    );
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
    expect(channel.sendToQueue).not.toHaveBeenCalled();
  });

  it('binds CoverIssueReported.v1 among consumer routing keys', () => {
    expect(NOTIFICATION_CONSUMER_ROUTING_KEYS).toContain(
      COVER_ISSUE_REPORTED_ROUTING_KEY,
    );
  });

  it('routes original CoverIssueReported.v1 delivery to the delivery service', async () => {
    delivery.handleDomainEvent.mockResolvedValue(undefined);
    await service.onMessage(
      message({
        routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY,
        type: COVER_ISSUE_REPORTED_ROUTING_KEY,
        content: coverContent(),
      }) as never,
    );

    expect(delivery.handleDomainEvent).toHaveBeenCalledWith(
      COVER_ISSUE_REPORTED_ROUTING_KEY,
      expect.objectContaining({
        reportId: '0192f5a0-0000-7000-8000-000000000010',
        issueType: 'MISSING',
      }),
      '0192f5a0-0000-7000-8000-000000000099',
    );
    expect(channel.ack).toHaveBeenCalled();
  });

  it('restores CoverIssueReported.v1 identity on first retry-queue delivery', async () => {
    delivery.handleDomainEvent.mockResolvedValue(undefined);

    await service.onMessage(
      message({
        // sendToQueue redelivery uses the queue name as fields.routingKey.
        routingKey: settings.queue,
        type: COVER_ISSUE_REPORTED_ROUTING_KEY,
        content: coverContent(),
        headers: {
          'x-retry-count': 1,
          [ORIGINAL_ROUTING_KEY_HEADER]: COVER_ISSUE_REPORTED_ROUTING_KEY,
        },
      }) as never,
    );

    expect(delivery.handleDomainEvent).toHaveBeenCalledWith(
      COVER_ISSUE_REPORTED_ROUTING_KEY,
      expect.objectContaining({ eventType: COVER_ISSUE_REPORTED_ROUTING_KEY }),
      '0192f5a0-0000-7000-8000-000000000099',
    );
    expect(channel.ack).toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('preserves original routing identity across second and subsequent retries', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new TransientEventError('db'));

    const firstRetry = message({
      routingKey: settings.queue,
      type: COVER_ISSUE_REPORTED_ROUTING_KEY,
      content: coverContent(),
      headers: {
        'x-retry-count': 1,
        [ORIGINAL_ROUTING_KEY_HEADER]: COVER_ISSUE_REPORTED_ROUTING_KEY,
      },
    });

    await service.onMessage(firstRetry as never);

    expect(delivery.handleDomainEvent).toHaveBeenCalledWith(
      COVER_ISSUE_REPORTED_ROUTING_KEY,
      expect.any(Object),
      '0192f5a0-0000-7000-8000-000000000099',
    );
    expect(channel.sendToQueue).toHaveBeenCalledWith(
      settings.queue,
      firstRetry.content,
      expect.objectContaining({
        messageId: '0192f5a0-0000-7000-8000-000000000099',
        type: COVER_ISSUE_REPORTED_ROUTING_KEY,
        contentType: 'application/json',
        appId: 'book-catalog-service',
        timestamp: 1_700_000_000,
        headers: expect.objectContaining({
          'x-retry-count': 2,
          [ORIGINAL_ROUTING_KEY_HEADER]: COVER_ISSUE_REPORTED_ROUTING_KEY,
        }),
      }),
      expect.any(Function),
    );
    expect(channel.ack).toHaveBeenCalled();
  });

  it('invokes the correct handler after retry using restored identity', async () => {
    delivery.handleDomainEvent.mockResolvedValue(undefined);
    await service.onMessage(
      message({
        routingKey: settings.queue,
        headers: {
          [ORIGINAL_ROUTING_KEY_HEADER]: COVER_ISSUE_REPORTED_ROUTING_KEY,
          'x-retry-count': 1,
        },
        content: coverContent(),
      }) as never,
    );
    expect(delivery.handleDomainEvent.mock.calls[0]?.[0]).toBe(
      COVER_ISSUE_REPORTED_ROUTING_KEY,
    );
  });

  it('falls back to allowlisted properties.type when header is absent', async () => {
    delivery.handleDomainEvent.mockResolvedValue(undefined);
    await service.onMessage(
      message({
        routingKey: settings.queue,
        type: COVER_ISSUE_REPORTED_ROUTING_KEY,
        content: coverContent(),
        headers: { 'x-retry-count': 1 },
      }) as never,
    );
    expect(delivery.handleDomainEvent).toHaveBeenCalledWith(
      COVER_ISSUE_REPORTED_ROUTING_KEY,
      expect.any(Object),
      expect.any(String),
    );
  });

  it('dead-letters when properties.type is outside the allowlist', async () => {
    delivery.handleDomainEvent.mockResolvedValue(undefined);
    await service.onMessage(
      message({
        routingKey: settings.queue,
        type: 'NotABoundEvent.v1',
        content: coverContent(),
        headers: { 'x-retry-count': 1 },
      }) as never,
    );
    expect(delivery.handleDomainEvent).not.toHaveBeenCalled();
    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('dead-letters invalid CoverIssueReported payloads before delivery', async () => {
    await service.onMessage(
      message({
        routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY,
        content: {
          eventId: 'not-a-uuid',
          eventType: COVER_ISSUE_REPORTED_ROUTING_KEY,
          eventVersion: 1,
          occurredAt: '2026-03-26T12:00:00.000Z',
          producer: 'book-catalog-service',
          aggregateType: 'CoverIssueReport',
          aggregateId: 'agg',
        },
      }) as never,
    );

    expect(delivery.handleDomainEvent).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('retries TransientEventError from cover-report delivery and stores original key', async () => {
    delivery.handleDomainEvent.mockRejectedValue(
      new TransientEventError(
        'Auth Service admin directory temporarily unavailable',
      ),
    );
    await service.onMessage(
      message({ routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY }) as never,
    );
    expect(channel.sendToQueue).toHaveBeenCalledWith(
      settings.queue,
      expect.any(Buffer),
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-retry-count': 1,
          [ORIGINAL_ROUTING_KEY_HEADER]: COVER_ISSUE_REPORTED_ROUTING_KEY,
        }),
      }),
      expect.any(Function),
    );
    expect(channel.ack).toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('dead-letters PermanentEventError from cover-report delivery', async () => {
    delivery.handleDomainEvent.mockRejectedValue(
      new PermanentEventError(
        'Service authentication configuration or authorization failed',
      ),
    );
    await service.onMessage(
      message({ routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY }) as never,
    );
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
    expect(channel.sendToQueue).not.toHaveBeenCalled();
  });

  it('dead-letters unknown event identities instead of silently acknowledging', async () => {
    await service.onMessage(
      message({
        routingKey: 'TotallyUnknown.v9',
        content: coverContent({ eventType: 'TotallyUnknown.v9' }),
      }) as never,
    );
    expect(delivery.handleDomainEvent).not.toHaveBeenCalled();
    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('dead-letters the original when retry republish throws', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new Error('db down'));
    channel.sendToQueue.mockImplementation(() => {
      throw new Error('broker unavailable');
    });

    await service.onMessage(
      message({ routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY }) as never,
    );

    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('dead-letters the original on retry publish backpressure', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new Error('db down'));
    channel.sendToQueue.mockReturnValue(false);

    await service.onMessage(
      message({ routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY }) as never,
    );

    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('dead-letters the original on negative retry publish confirmation', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new Error('db down'));
    channel.sendToQueue.mockImplementation(
      (
        _queue: string,
        _content: Buffer,
        _options: unknown,
        callback?: (err: Error | null) => void,
      ) => {
        callback?.(new Error('publisher nack'));
        return true;
      },
    );

    await service.onMessage(
      message({ routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY }) as never,
    );

    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('does not ack after a late confirm once backpressure already rejected', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new Error('db down'));
    let lateConfirm: ((err: Error | null) => void) | undefined;
    channel.sendToQueue.mockImplementation(
      (
        _queue: string,
        _content: Buffer,
        _options: unknown,
        callback?: (err: Error | null) => void,
      ) => {
        lateConfirm = callback;
        return false;
      },
    );

    await service.onMessage(
      message({ routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY }) as never,
    );

    expect(channel.nack).toHaveBeenCalledTimes(1);
    expect(channel.ack).not.toHaveBeenCalled();

    lateConfirm?.(null);
    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledTimes(1);
  });

  it('does not hot-loop when retry publication keeps failing', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new TransientEventError('db'));
    channel.sendToQueue.mockImplementation(() => {
      throw new Error('broker unavailable');
    });

    const msg = message({ routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY });
    await service.onMessage(msg as never);
    await service.onMessage(msg as never);
    await service.onMessage(msg as never);

    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledTimes(3);
    for (const call of channel.nack.mock.calls) {
      expect(call).toEqual([expect.anything(), false, false]);
    }
    // Original headers are never mutated; DLQ avoids requeue with stale count.
    expect(msg.properties.headers).toEqual({});
  });

  it('after partial fan-out failure, retry redelivers CoverIssueReported to the same handler', async () => {
    delivery.handleDomainEvent
      .mockRejectedValueOnce(new TransientEventError('db after first admin'))
      .mockResolvedValueOnce(undefined);

    await service.onMessage(
      message({ routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY }) as never,
    );

    const republished = channel.sendToQueue.mock.calls[0];
    expect(republished?.[2]?.headers?.[ORIGINAL_ROUTING_KEY_HEADER]).toBe(
      COVER_ISSUE_REPORTED_ROUTING_KEY,
    );
    expect(republished?.[2]?.headers?.['x-retry-count']).toBe(1);

    await service.onMessage(
      message({
        routingKey: settings.queue,
        content: coverContent(),
        type: COVER_ISSUE_REPORTED_ROUTING_KEY,
        headers: {
          'x-retry-count': 1,
          [ORIGINAL_ROUTING_KEY_HEADER]: COVER_ISSUE_REPORTED_ROUTING_KEY,
        },
      }) as never,
    );

    expect(delivery.handleDomainEvent).toHaveBeenCalledTimes(2);
    expect(delivery.handleDomainEvent).toHaveBeenLastCalledWith(
      COVER_ISSUE_REPORTED_ROUTING_KEY,
      expect.objectContaining({
        reportId: '0192f5a0-0000-7000-8000-000000000010',
      }),
      '0192f5a0-0000-7000-8000-000000000099',
    );
  });

  it('skips ack/nack safely when the channel closed during processing', async () => {
    delivery.handleDomainEvent.mockImplementation(async () => {
      (service as unknown as { channel: undefined }).channel = undefined;
    });

    await expect(service.onMessage(message() as never)).resolves.toBeUndefined();
    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('swallows thrown ack/nack after the channel reports closed', async () => {
    delivery.handleDomainEvent.mockResolvedValue(undefined);
    channel.ack.mockImplementation(() => {
      throw new Error('Channel closed');
    });

    await expect(service.onMessage(message() as never)).resolves.toBeUndefined();
    expect(channel.ack).toHaveBeenCalled();
  });

  it('prevents duplicate acknowledgement for the same delivery', async () => {
    delivery.handleDomainEvent.mockResolvedValue(undefined);
    await service.onMessage(message() as never);
    expect(channel.ack).toHaveBeenCalledTimes(1);
  });
});

describe('resolveDispatchRoutingKey', () => {
  it('prefers fields.routingKey, then header, then allowlisted type', () => {
    expect(
      resolveDispatchRoutingKey({
        fields: { routingKey: COVER_ISSUE_REPORTED_ROUTING_KEY },
        properties: { headers: {}, type: READING_STARTED_ROUTING_KEY },
      } as never),
    ).toBe(COVER_ISSUE_REPORTED_ROUTING_KEY);

    expect(
      resolveDispatchRoutingKey({
        fields: { routingKey: 'notification-service.notifications' },
        properties: {
          headers: {
            [ORIGINAL_ROUTING_KEY_HEADER]: COVER_ISSUE_REPORTED_ROUTING_KEY,
          },
          type: READING_STARTED_ROUTING_KEY,
        },
      } as never),
    ).toBe(COVER_ISSUE_REPORTED_ROUTING_KEY);

    expect(
      resolveDispatchRoutingKey({
        fields: { routingKey: 'notification-service.notifications' },
        properties: {
          headers: {},
          type: COVER_ISSUE_REPORTED_ROUTING_KEY,
        },
      } as never),
    ).toBe(COVER_ISSUE_REPORTED_ROUTING_KEY);

    expect(
      resolveDispatchRoutingKey({
        fields: { routingKey: 'notification-service.notifications' },
        properties: { headers: {}, type: 'Evil.v1' },
      } as never),
    ).toBeNull();
  });
});

describe('reconnectDelayMs', () => {
  it('is bounded by max and never below base', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(reconnectDelayMs(1, 100, 400)).toBe(100);
    expect(reconnectDelayMs(2, 100, 400)).toBe(200);
    expect(reconnectDelayMs(3, 100, 400)).toBe(400);
    expect(reconnectDelayMs(10, 100, 400)).toBe(400);

    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const jittered = reconnectDelayMs(3, 100, 400);
    expect(jittered).toBeGreaterThanOrEqual(100);
    expect(jittered).toBeLessThanOrEqual(400);
    vi.restoreAllMocks();
  });
});

describe('NotificationConsumerService reconnection and shutdown', () => {
  class FakeChannel extends EventEmitter {
    readonly prefetch = vi.fn().mockResolvedValue(undefined);
    readonly assertExchange = vi.fn().mockResolvedValue({});
    readonly assertQueue = vi.fn().mockResolvedValue({});
    readonly bindQueue = vi.fn().mockResolvedValue({});
    readonly consume = vi.fn().mockResolvedValue({ consumerTag: 'ctag-1' });
    readonly cancel = vi.fn().mockResolvedValue(undefined);
    readonly close = vi.fn().mockResolvedValue(undefined);
    readonly ack = vi.fn();
    readonly nack = vi.fn();
    readonly sendToQueue = vi.fn(
      (
        _queue: string,
        _content: Buffer,
        _options: unknown,
        callback?: (err: Error | null) => void,
      ) => {
        callback?.(null);
        return true;
      },
    );

    constructor() {
      super();
      // Keep a permanent noop so post-unwatch `error` emissions do not throw.
      this.on('error', () => undefined);
    }
  }

  class FakeConnection extends EventEmitter {
    readonly channel = new FakeChannel();
    readonly createConfirmChannel = vi.fn().mockResolvedValue(this.channel);
    readonly close = vi.fn().mockResolvedValue(undefined);

    constructor() {
      super();
      this.on('error', () => undefined);
    }
  }

  const settings = { ...BASE_SETTINGS };
  const delivery = {
    handleDomainEvent: vi.fn(),
  };

  let service: NotificationConsumerService;
  let connection: FakeConnection;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    connection = new FakeConnection();
    connectMock.mockReset();
    connectMock.mockResolvedValue(connection as never);
    delivery.handleDomainEvent.mockResolvedValue(undefined);
    service = new NotificationConsumerService(
      settings as never,
      delivery as never,
    );
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    vi.useRealTimers();
  });

  async function flushMicrotasks(): Promise<void> {
    // Startup awaits one bindQueue per routing key before consume().
    for (let i = 0; i < 60; i += 1) {
      await Promise.resolve();
    }
  }

  function readingMessage() {
    return {
      content: Buffer.from(
        JSON.stringify({
          eventId: '0192f5a0-0000-7000-8000-000000000099',
          eventType: READING_STARTED_ROUTING_KEY,
          eventVersion: 1,
          occurredAt: '2026-03-26T12:00:00.000Z',
          producer: 'reading-service',
          aggregateType: 'LibraryEntry',
          aggregateId: 'entry',
          userId: '0192f5a0-0000-7000-8000-000000000001',
          bookId: '0192f5a0-0000-7000-8000-000000000003',
        }),
      ),
      fields: { routingKey: READING_STARTED_ROUTING_KEY },
      properties: {
        messageId: '0192f5a0-0000-7000-8000-000000000099',
        contentType: 'application/json',
        headers: {},
      },
    };
  }

  it('does not connect when disabled', async () => {
    const disabled = new NotificationConsumerService(
      { ...settings, enabled: false } as never,
      delivery as never,
    );
    await disabled.onModuleInit();
    expect(connectMock).not.toHaveBeenCalled();
    await disabled.onModuleDestroy();
  });

  it('retries after initial connection failure then starts a consumer', async () => {
    connectMock
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(connection as never);

    await service.onModuleInit();
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(2);
    expect(connection.createConfirmChannel).toHaveBeenCalled();
    expect(connection.channel.consume).toHaveBeenCalledTimes(1);
  });

  it('reconnects after unexpected connection closure', async () => {
    await service.onModuleInit();
    await flushMicrotasks();
    expect(connection.channel.consume).toHaveBeenCalledTimes(1);

    const second = new FakeConnection();
    connectMock.mockResolvedValueOnce(second as never);
    connection.emit('close');
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();

    expect(connectMock).toHaveBeenCalledTimes(2);
    expect(second.channel.consume).toHaveBeenCalledTimes(1);
  });

  it('reconnects after unexpected channel closure', async () => {
    await service.onModuleInit();
    await flushMicrotasks();

    const second = new FakeConnection();
    connectMock.mockResolvedValueOnce(second as never);
    connection.channel.emit('close');
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();

    expect(connectMock).toHaveBeenCalledTimes(2);
    expect(second.channel.consume).toHaveBeenCalledTimes(1);
  });

  it('does not create duplicate consumers from multiple close/error events', async () => {
    await service.onModuleInit();
    await flushMicrotasks();

    const second = new FakeConnection();
    connectMock.mockResolvedValue(second as never);
    connection.emit('error', new Error('boom'));
    connection.emit('close');
    connection.channel.emit('error', new Error('chan'));
    connection.channel.emit('close');
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();

    expect(second.channel.consume).toHaveBeenCalledTimes(1);
  });

  it('backs off across repeated failures and cancels reconnect on shutdown', async () => {
    connectMock.mockRejectedValue(new Error('down'));
    await service.onModuleInit();
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(100);
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(200);
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(3);

    await service.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(10_000);
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(3);
  });

  it('prevents duplicate concurrent reconnect attempts', async () => {
    let release!: () => void;
    const gate = new Promise<FakeConnection>((resolve) => {
      release = () => resolve(connection);
    });
    connectMock.mockImplementationOnce(() => gate as never);

    service.enableForTests();
    const first = service.ensureConnectedForTests();
    const second = service.ensureConnectedForTests();
    release();
    await Promise.all([first, second]);
    await vi.advanceTimersByTimeAsync(0);

    expect(connectMock).toHaveBeenCalledTimes(1);
    expect(connection.channel.consume).toHaveBeenCalledTimes(1);
  });

  it('creates only one consumer after a successful reconnect', async () => {
    await service.onModuleInit();
    await flushMicrotasks();

    const second = new FakeConnection();
    connectMock.mockResolvedValueOnce(second as never);
    connection.emit('close');
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();

    expect(second.channel.consume).toHaveBeenCalledTimes(1);
  });

  it('waits for an in-flight handler before closing the channel on shutdown', async () => {
    await service.onModuleInit();
    await flushMicrotasks();

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    delivery.handleDomainEvent.mockImplementation(() => gate);

    service.dispatchMessageForTests(readingMessage() as never);
    await flushMicrotasks();
    expect(service.inFlightCountForTests()).toBe(1);

    const shutdown = service.onModuleDestroy();
    await flushMicrotasks();
    expect(connection.channel.close).not.toHaveBeenCalled();

    release();
    await flushMicrotasks();
    await shutdown;

    expect(connection.channel.cancel).toHaveBeenCalledWith('ctag-1');
    expect(connection.channel.close).toHaveBeenCalled();
    expect(connection.channel.ack).toHaveBeenCalled();
  });

  it('closes the channel after shutdown timeout so messages can redeliver', async () => {
    const local = new NotificationConsumerService(
      { ...settings, shutdownTimeoutMs: 300 } as never,
      delivery as never,
    );
    connectMock.mockResolvedValue(connection as never);
    await local.onModuleInit();
    await flushMicrotasks();

    delivery.handleDomainEvent.mockImplementation(
      () => new Promise(() => undefined),
    );
    local.dispatchMessageForTests(readingMessage() as never);
    await flushMicrotasks();

    const shutdown = local.onModuleDestroy();
    await flushMicrotasks();
    expect(connection.channel.close).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(300);
    await flushMicrotasks();
    await shutdown;

    expect(connection.channel.cancel).toHaveBeenCalled();
    expect(connection.channel.close).toHaveBeenCalled();
    expect(connection.channel.ack).not.toHaveBeenCalled();
  });

  it('handles channel close during processing without unhandled rejection', async () => {
    await service.onModuleInit();
    await flushMicrotasks();

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);

    try {
      delivery.handleDomainEvent.mockImplementation(async () => {
        connection.channel.emit('close');
        await flushMicrotasks();
      });

      service.dispatchMessageForTests(readingMessage() as never);
      await flushMicrotasks();
      await vi.advanceTimersByTimeAsync(0);
      await flushMicrotasks();

      expect(unhandled).toEqual([]);
      expect(connection.channel.ack).not.toHaveBeenCalled();
    } finally {
      process.removeListener('unhandledRejection', onUnhandled);
    }
  });

  it('does not reconnect after shutdown begins', async () => {
    await service.onModuleInit();
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(1);

    const shutdown = service.onModuleDestroy();
    connection.emit('close');
    connection.channel.emit('close');
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(10_000);
    await flushMicrotasks();
    await shutdown;

    expect(connectMock).toHaveBeenCalledTimes(1);
  });

  it('ignores pending ConfirmChannel callbacks after shutdown closed the channel', async () => {
    await service.onModuleInit();
    await flushMicrotasks();

    let confirm: ((err: Error | null) => void) | undefined;
    connection.channel.sendToQueue.mockImplementation(
      (
        _queue: string,
        _content: Buffer,
        _options: unknown,
        callback?: (err: Error | null) => void,
      ) => {
        confirm = callback;
        return true;
      },
    );
    delivery.handleDomainEvent.mockRejectedValue(new TransientEventError('db'));

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);

    try {
      service.dispatchMessageForTests(readingMessage() as never);
      await flushMicrotasks();
      expect(service.inFlightCountForTests()).toBe(1);

      const shutdown = service.onModuleDestroy();
      await vi.advanceTimersByTimeAsync(settings.shutdownTimeoutMs);
      await flushMicrotasks();
      await shutdown;

      confirm?.(null);
      await flushMicrotasks();

      expect(unhandled).toEqual([]);
      // Channel already closed/cleared; late confirm must not ack.
      expect(connection.channel.ack).not.toHaveBeenCalled();
    } finally {
      process.removeListener('unhandledRejection', onUnhandled);
    }
  });

  it('recovers topology after reconnect', async () => {
    await service.onModuleInit();
    await flushMicrotasks();

    const second = new FakeConnection();
    connectMock.mockResolvedValueOnce(second as never);
    connection.emit('close');
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();

    expect(second.channel.assertExchange).toHaveBeenCalled();
    expect(second.channel.assertQueue).toHaveBeenCalled();
    expect(second.channel.bindQueue).toHaveBeenCalled();
    expect(second.channel.prefetch).toHaveBeenCalledWith(settings.prefetch);
    expect(second.channel.consume).toHaveBeenCalledTimes(1);
  });
});
