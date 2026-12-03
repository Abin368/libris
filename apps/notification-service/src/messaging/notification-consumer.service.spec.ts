import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PermanentEventError,
  READING_STARTED_ROUTING_KEY,
} from '../events/notification-events.js';
import { NotificationConsumerService } from './notification-consumer.service.js';

describe('NotificationConsumerService', () => {
  const settings = {
    enabled: true,
    rabbitUrl: 'amqp://localhost',
    exchange: 'libris.events',
    heartbeat: 60,
    queue: 'notification-service.notifications',
    dlq: 'notification-service.notifications.dlq',
    prefetch: 10,
    maxRetries: 2,
  };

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
    service = new NotificationConsumerService(
      settings as never,
      delivery as never,
    );
    (service as unknown as { channel: typeof channel }).channel = channel;
  });

  function message(overrides: {
    routingKey?: string;
    content?: object;
    headers?: Record<string, unknown>;
  } = {}) {
    const content = Buffer.from(
      JSON.stringify(
        overrides.content ?? {
          eventId: '0192f5a0-0000-7000-8000-000000000099',
          eventType: READING_STARTED_ROUTING_KEY,
          eventVersion: 1,
          occurredAt: '2026-03-26T12:00:00.000Z',
          producer: 'reading-service',
          aggregateType: 'LibraryEntry',
          aggregateId: 'entry',
          userId: '0192f5a0-0000-7000-8000-000000000001',
          bookId: '0192f5a0-0000-7000-8000-000000000003',
        },
      ),
    );
    return {
      content,
      fields: { routingKey: overrides.routingKey ?? READING_STARTED_ROUTING_KEY },
      properties: {
        messageId: '0192f5a0-0000-7000-8000-000000000099',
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

  it('retries transient failures via republish then ack', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new Error('db down'));
    await service.onMessage(message() as never);
    expect(channel.sendToQueue).toHaveBeenCalledWith(
      settings.queue,
      expect.any(Buffer),
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-retry-count': 1 }),
      }),
    );
    expect(channel.ack).toHaveBeenCalled();
  });

  it('dead-letters after max retries', async () => {
    delivery.handleDomainEvent.mockRejectedValue(new Error('db down'));
    await service.onMessage(
      message({ headers: { 'x-retry-count': 2 } }) as never,
    );
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
    expect(channel.sendToQueue).not.toHaveBeenCalled();
  });
});
