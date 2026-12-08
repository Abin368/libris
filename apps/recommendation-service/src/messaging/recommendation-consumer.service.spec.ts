import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BOOK_COVER_UPDATED_ROUTING_KEY,
  PermanentEventError,
} from '../events/recommendation-consumer-events.js';
import { RecommendationConsumerService } from './recommendation-consumer.service.js';

vi.mock('amqplib', () => ({ connect: vi.fn() }));

import { connect } from 'amqplib';

const connectMock = vi.mocked(connect);

const VALID_PAYLOAD = {
  eventId: '0192f5a0-0000-7000-8000-000000000099',
  eventType: BOOK_COVER_UPDATED_ROUTING_KEY,
  eventVersion: 1,
  occurredAt: '2026-03-26T12:00:00.000Z',
  producer: 'book-catalog-service',
  aggregateType: 'Book',
  aggregateId: '0192f5a0-0000-7000-8000-000000000001',
  bookId: '0192f5a0-0000-7000-8000-000000000001',
  providerVolumeId: 'google-volume-1',
  coverImageUrl: 'https://cdn.example.com/cover.jpg',
  coverOverrideUrl: null,
};

describe('RecommendationConsumerService message handling', () => {
  const settings = {
    enabled: true,
    rabbitUrl: 'amqp://localhost',
    exchange: 'libris.events',
    heartbeat: 60,
    queue: 'recommendation-service.cache-invalidation',
    dlq: 'recommendation-service.cache-invalidation.dlq',
    prefetch: 10,
    maxRetries: 2,
    reconnectBaseDelayMs: 100,
    reconnectMaxDelayMs: 400,
  };

  const cacheInvalidation = {
    handleBookCoverUpdated: vi.fn(),
  };

  const channel = {
    ack: vi.fn(),
    nack: vi.fn(),
    sendToQueue: vi.fn(),
  };

  let service: RecommendationConsumerService;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    service = new RecommendationConsumerService(
      settings as never,
      cacheInvalidation as never,
    );
    service.enableForTests();
    (service as unknown as { channel: typeof channel }).channel = channel;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function bookCoverMessage(overrides: {
    routingKey?: string;
    content?: object;
    headers?: Record<string, unknown>;
    type?: string;
  } = {}) {
    const content = Buffer.from(
      JSON.stringify(overrides.content ?? VALID_PAYLOAD),
    );
    return {
      content,
      fields: {
        routingKey: overrides.routingKey ?? BOOK_COVER_UPDATED_ROUTING_KEY,
      },
      properties: {
        messageId: VALID_PAYLOAD.eventId,
        contentType: 'application/json',
        type: overrides.type ?? BOOK_COVER_UPDATED_ROUTING_KEY,
        headers: overrides.headers ?? {},
      },
    };
  }

  async function runMessage(msg: ReturnType<typeof bookCoverMessage>) {
    const pending = service.onMessage(msg as never);
    await vi.runAllTimersAsync();
    await pending;
  }

  it('acks after normal exchange delivery invalidates caches', async () => {
    cacheInvalidation.handleBookCoverUpdated.mockResolvedValue(undefined);
    await runMessage(bookCoverMessage());
    expect(cacheInvalidation.handleBookCoverUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: BOOK_COVER_UPDATED_ROUTING_KEY,
        bookId: VALID_PAYLOAD.bookId,
      }),
    );
    expect(channel.ack).toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('processes a retry delivery whose routing key is the queue name', async () => {
    cacheInvalidation.handleBookCoverUpdated.mockResolvedValue(undefined);
    await runMessage(
      bookCoverMessage({
        routingKey: settings.queue,
        headers: { 'x-retry-count': 1 },
      }),
    );
    expect(cacheInvalidation.handleBookCoverUpdated).toHaveBeenCalledTimes(1);
    expect(channel.ack).toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('retries via sendToQueue while preserving payload and headers', async () => {
    cacheInvalidation.handleBookCoverUpdated.mockRejectedValue(
      new Error('db down'),
    );
    await runMessage(bookCoverMessage());
    expect(channel.sendToQueue).toHaveBeenCalledWith(
      settings.queue,
      expect.any(Buffer),
      expect.objectContaining({
        messageId: VALID_PAYLOAD.eventId,
        type: BOOK_COVER_UPDATED_ROUTING_KEY,
        headers: expect.objectContaining({ 'x-retry-count': 1 }),
      }),
    );
    expect(channel.ack).toHaveBeenCalled();
  });

  it('dead-letters invalid event type or version without calling the handler', async () => {
    await runMessage(
      bookCoverMessage({
        content: { ...VALID_PAYLOAD, eventType: 'OtherEvent.v1' },
      }),
    );
    expect(cacheInvalidation.handleBookCoverUpdated).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);

    vi.clearAllMocks();
    await runMessage(
      bookCoverMessage({
        content: { ...VALID_PAYLOAD, eventVersion: 2 },
      }),
    );
    expect(cacheInvalidation.handleBookCoverUpdated).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('handles transient failure then successful retry', async () => {
    cacheInvalidation.handleBookCoverUpdated
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce(undefined);

    await runMessage(bookCoverMessage());
    expect(channel.sendToQueue).toHaveBeenCalledTimes(1);

    const republished = channel.sendToQueue.mock.calls[0] as unknown as [
      string,
      Buffer,
      { headers: Record<string, unknown> },
    ];
    await runMessage(
      bookCoverMessage({
        routingKey: settings.queue,
        headers: republished[2].headers,
      }),
    );
    expect(cacheInvalidation.handleBookCoverUpdated).toHaveBeenCalledTimes(2);
    expect(channel.ack).toHaveBeenCalledTimes(2);
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('treats duplicate delivery as harmless idempotent invalidation', async () => {
    cacheInvalidation.handleBookCoverUpdated.mockResolvedValue(undefined);
    const msg = bookCoverMessage();
    await runMessage(msg);
    await runMessage(msg);
    expect(cacheInvalidation.handleBookCoverUpdated).toHaveBeenCalledTimes(2);
    expect(channel.ack).toHaveBeenCalledTimes(2);
  });

  it('dead-letters permanent payload failures', async () => {
    await runMessage(
      bookCoverMessage({
        content: {
          eventId: 'not-a-uuid',
          eventType: BOOK_COVER_UPDATED_ROUTING_KEY,
          eventVersion: 1,
        },
      }),
    );
    expect(cacheInvalidation.handleBookCoverUpdated).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('dead-letters after max retries', async () => {
    cacheInvalidation.handleBookCoverUpdated.mockRejectedValue(
      new PermanentEventError('should not retry'),
    );
    await runMessage(bookCoverMessage());
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
    expect(channel.sendToQueue).not.toHaveBeenCalled();
  });
});

describe('RecommendationConsumerService reconnection', () => {
  class FakeChannel extends EventEmitter {
    readonly prefetch = vi.fn().mockResolvedValue(undefined);
    readonly assertExchange = vi.fn().mockResolvedValue({});
    readonly assertQueue = vi.fn().mockResolvedValue({});
    readonly bindQueue = vi.fn().mockResolvedValue({});
    readonly consume = vi
      .fn()
      .mockResolvedValue({ consumerTag: 'ctag-1' });
    readonly cancel = vi.fn().mockResolvedValue(undefined);
    readonly close = vi.fn().mockResolvedValue(undefined);
  }

  class FakeConnection extends EventEmitter {
    readonly channel = new FakeChannel();
    readonly createChannel = vi.fn().mockResolvedValue(this.channel);
    readonly close = vi.fn().mockResolvedValue(undefined);
  }

  const settings = {
    enabled: true,
    rabbitUrl: 'amqp://localhost',
    exchange: 'libris.events',
    heartbeat: 60,
    queue: 'recommendation-service.cache-invalidation',
    dlq: 'recommendation-service.cache-invalidation.dlq',
    prefetch: 10,
    maxRetries: 2,
    reconnectBaseDelayMs: 100,
    reconnectMaxDelayMs: 400,
  };

  const cacheInvalidation = {
    handleBookCoverUpdated: vi.fn(),
  };

  let service: RecommendationConsumerService;
  let connection: FakeConnection;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    connection = new FakeConnection();
    connectMock.mockReset();
    connectMock.mockResolvedValue(connection as never);
    service = new RecommendationConsumerService(
      settings as never,
      cacheInvalidation as never,
    );
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    vi.useRealTimers();
  });

  it('does not connect when disabled', async () => {
    const disabled = new RecommendationConsumerService(
      { ...settings, enabled: false } as never,
      cacheInvalidation as never,
    );
    await disabled.onModuleInit();
    expect(connectMock).not.toHaveBeenCalled();
    await disabled.onModuleDestroy();
  });

  async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 20; i += 1) {
      await Promise.resolve();
    }
  }

  it('retries after initial connection failure', async () => {
    connectMock
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(connection as never);

    await service.onModuleInit();
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(2);
    expect(connection.createChannel).toHaveBeenCalled();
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

  it('backs off across repeated failures', async () => {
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

  it('cancels pending reconnect on shutdown', async () => {
    connectMock.mockRejectedValue(new Error('down'));
    await service.onModuleInit();
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(1);

    await service.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(10_000);
    await flushMicrotasks();
    expect(connectMock).toHaveBeenCalledTimes(1);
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
});
