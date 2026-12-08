import { EventEmitter } from 'node:events';

import { Logger } from '@nestjs/common';
import { connect } from 'amqplib';

import { OutboxPublishError } from './outbox-error.js';
import type { OutboxErrorCode } from './outbox-error.js';
import type { OutboxPublisherSettings } from './outbox-publisher.settings.js';
import type { OutboxTransportEvent } from './outbox-transport.js';
import { RabbitMqOutboxTransport } from './rabbitmq-outbox-transport.js';

vi.mock('amqplib', () => ({ connect: vi.fn() }));

const SECRET_USER = 'rabbituser';
const SECRET_PASSWORD = 'supersecretpw';
const RABBITMQ_URL = `amqp://${SECRET_USER}:${SECRET_PASSWORD}@rabbit.internal:5672/libris`;
const PROFILE_SECRET = 'ada-lovelace-private-name';

type ConfirmCallback = (err: Error | null) => void;

class FakeChannel extends EventEmitter {
  readonly callbacks: ConfirmCallback[] = [];
  readonly options: Array<Record<string, unknown>> = [];
  publishResult = true;
  readonly assertExchange = vi.fn().mockResolvedValue({ exchange: 'x' });
  readonly close = vi.fn().mockResolvedValue(undefined);
  readonly publish = vi.fn(
    (
      _exchange: string,
      _routingKey: string,
      _body: Buffer,
      options: Record<string, unknown>,
      callback: ConfirmCallback,
    ) => {
      this.options.push(options);
      this.callbacks.push(callback);
      return this.publishResult;
    },
  );

  ack(index = 0): void {
    this.callbacks[index]?.(null);
  }

  nack(index = 0): void {
    this.callbacks[index]?.(new Error('message nacked'));
  }

  /** Simulates an unroutable mandatory publish: return then confirm. */
  returnThenAck(index = 0): void {
    const options = this.options[index] ?? {};
    this.emit('return', {
      properties: { messageId: options.messageId },
    });
    this.callbacks[index]?.(null);
  }

  /** What amqplib does when the channel closes: fail pending confirms, then emit. */
  closeFromBroker(): void {
    for (const callback of this.callbacks) {
      callback(new Error('channel closed'));
    }
    this.emit('error', new Error(`PRECONDITION_FAILED ${PROFILE_SECRET}`));
    this.emit('close');
  }
}

class FakeConnection extends EventEmitter {
  readonly channel = new FakeChannel();
  readonly createConfirmChannel = vi.fn().mockResolvedValue(this.channel);
  readonly close = vi.fn().mockResolvedValue(undefined);

  /** What amqplib does when the socket dies: channels close first, then the connection. */
  drop(): void {
    for (const callback of this.channel.callbacks) {
      callback(new Error('channel closed'));
    }
    this.channel.emit('close');
    this.emit('error', new Error(`read ECONNRESET ${RABBITMQ_URL}`));
    this.emit('close', new Error(`closed ${RABBITMQ_URL}`));
  }
}

const connectMock = vi.mocked(connect);

const settings = (
  overrides: Partial<Record<string, unknown>> = {},
): OutboxPublisherSettings =>
  ({
    rabbitmqUrl: RABBITMQ_URL,
    exchange: 'libris.events',
    heartbeatSec: 30,
    connectTimeoutMs: 5000,
    publishTimeoutMs: 4000,
    shutdownTimeoutMs: 3000,
    instanceId: 'book-catalog-service:test-host:1:abc',
    ...overrides,
  }) as unknown as OutboxPublisherSettings;

const event = (
  overrides: Partial<OutboxTransportEvent> = {},
): OutboxTransportEvent => ({
  id: '0b0f6d2e-6a5c-4a43-a0d1-1f2f6d3c9a11',
  aggregateType: 'UserProfile',
  aggregateId: '5f8d0d55-7c2e-4a43-9d5e-0a3d7a1f2b10',
  eventType: 'UserProfileUpdated.v1',
  eventVersion: 1,
  payload: { eventId: 'e1', displayName: PROFILE_SECRET },
  createdAt: new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 678)),
  ...overrides,
});

/** Lets chained promise callbacks and queued microtasks run. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
};

interface Tracked {
  state: 'pending' | 'resolved' | 'rejected';
  error?: unknown;
  promise: Promise<void>;
}

/** Observes a promise without awaiting it, so unconfirmed publishes can be asserted pending. */
const track = (promise: Promise<void>): Tracked => {
  const tracked: Tracked = { state: 'pending', promise };
  promise.then(
    () => {
      tracked.state = 'resolved';
    },
    (error: unknown) => {
      tracked.state = 'rejected';
      tracked.error = error;
    },
  );
  return tracked;
};

const expectCode = (tracked: Tracked, code: OutboxErrorCode): void => {
  expect(tracked.state).toBe('rejected');
  expect(tracked.error).toBeInstanceOf(OutboxPublishError);
  expect((tracked.error as OutboxPublishError).code).toBe(code);
};

describe('RabbitMqOutboxTransport', () => {
  let connection: FakeConnection;
  let channel: FakeChannel;
  let logged: unknown[][];

  const newTransport = (overrides: Partial<Record<string, unknown>> = {}) =>
    new RabbitMqOutboxTransport(settings(overrides));

  const connectedTransport = async (
    overrides: Partial<Record<string, unknown>> = {},
  ) => {
    const transport = newTransport(overrides);
    await transport.connect();
    return transport;
  };

  beforeEach(() => {
    connection = new FakeConnection();
    channel = connection.channel;
    connectMock.mockReset();
    connectMock.mockResolvedValue(connection as never);

    logged = [];
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation(
        (...args: unknown[]) => {
          logged.push(args);
        },
      );
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('construction', () => {
    it('does not connect until connect() is called', () => {
      const transport = newTransport();

      expect(connectMock).not.toHaveBeenCalled();
      expect(transport.isConnected()).toBe(false);
    });
  });

  describe('connect', () => {
    it('uses the configured URL, heartbeat and connection timeout', async () => {
      const transport = await connectedTransport({
        heartbeatSec: 15,
        connectTimeoutMs: 2500,
      });

      expect(connectMock).toHaveBeenCalledTimes(1);
      const [url, socketOptions] = connectMock.mock.calls[0] as unknown as [
        string,
        Record<string, unknown>,
      ];
      const parsed = new URL(url);
      expect(parsed.searchParams.get('heartbeat')).toBe('15');
      expect(parsed.hostname).toBe('rabbit.internal');
      expect(parsed.username).toBe(SECRET_USER);
      expect(parsed.password).toBe(SECRET_PASSWORD);
      expect(parsed.pathname).toBe('/libris');
      expect(socketOptions).toMatchObject({ timeout: 2500 });
      expect(transport.isConnected()).toBe(true);
    });

    it('overrides a heartbeat already present in the URL', async () => {
      await connectedTransport({
        rabbitmqUrl: 'amqp://u:p@host:5672?heartbeat=600',
      });

      const [url] = connectMock.mock.calls[0] as unknown as [string];
      expect(new URL(url).searchParams.getAll('heartbeat')).toEqual(['30']);
    });

    it('creates a confirm channel and asserts the durable topic exchange', async () => {
      await connectedTransport();

      expect(connection.createConfirmChannel).toHaveBeenCalledTimes(1);
      expect(channel.assertExchange).toHaveBeenCalledWith(
        'libris.events',
        'topic',
        { durable: true, autoDelete: false },
      );
    });

    it('uses the configured exchange name', async () => {
      await connectedTransport({ exchange: 'custom.events' });

      expect(channel.assertExchange).toHaveBeenCalledWith(
        'custom.events',
        'topic',
        { durable: true, autoDelete: false },
      );
    });

    it('rejects with BROKER_CONNECTION_LOST and does not throw synchronously when the broker is unreachable', async () => {
      connectMock.mockRejectedValue(
        Object.assign(new Error(`connect ECONNREFUSED ${RABBITMQ_URL}`), {
          code: 'ECONNREFUSED',
        }),
      );
      const transport = newTransport();

      const result = track(transport.connect());
      await flush();

      expectCode(result, 'BROKER_CONNECTION_LOST');
      expect(transport.isConnected()).toBe(false);
    });

    it('rejects with BROKER_CONNECTION_LOST when no URL is configured', async () => {
      const transport = newTransport({ rabbitmqUrl: undefined });

      const result = track(transport.connect());
      await flush();

      expectCode(result, 'BROKER_CONNECTION_LOST');
      expect(connectMock).not.toHaveBeenCalled();
    });

    it('rejects with BROKER_CONNECTION_LOST for a malformed URL', async () => {
      const transport = newTransport({ rabbitmqUrl: 'not a url' });

      const result = track(transport.connect());
      await flush();

      expectCode(result, 'BROKER_CONNECTION_LOST');
      expect(connectMock).not.toHaveBeenCalled();
    });

    it('gives up after the connection timeout and closes a connection that opens too late', async () => {
      vi.useFakeTimers();
      let openLate: (value: unknown) => void = () => undefined;
      connectMock.mockReturnValue(
        new Promise((resolve) => {
          openLate = resolve;
        }) as never,
      );
      const transport = newTransport();

      const result = track(transport.connect());
      await vi.advanceTimersByTimeAsync(5000);
      expectCode(result, 'BROKER_CONNECTION_LOST');

      openLate(connection);
      await vi.advanceTimersByTimeAsync(0);
      await flush();

      expect(connection.close).toHaveBeenCalled();
      expect(connection.createConfirmChannel).not.toHaveBeenCalled();
      expect(transport.isConnected()).toBe(false);
    });

    it('does not create duplicate connections or channels on repeated or concurrent connect() calls', async () => {
      const transport = newTransport();

      await Promise.all([
        transport.connect(),
        transport.connect(),
        transport.connect(),
      ]);
      await transport.connect();
      await transport.connect();

      expect(connectMock).toHaveBeenCalledTimes(1);
      expect(connection.createConfirmChannel).toHaveBeenCalledTimes(1);
      expect(channel.assertExchange).toHaveBeenCalledTimes(1);
    });

    it('closes the connection and stays disconnected when channel setup fails', async () => {
      connection.createConfirmChannel.mockRejectedValue(
        new Error(`channel failed for ${RABBITMQ_URL}`),
      );
      const transport = newTransport();

      const result = track(transport.connect());
      await flush();

      expectCode(result, 'BROKER_CONNECTION_LOST');
      expect(connection.close).toHaveBeenCalled();
      expect(transport.isConnected()).toBe(false);
    });

    it('closes the connection when asserting the exchange fails', async () => {
      channel.assertExchange.mockRejectedValue(
        Object.assign(new Error('PRECONDITION_FAILED'), { code: 406 }),
      );
      const transport = newTransport();

      const result = track(transport.connect());
      await flush();

      expectCode(result, 'BROKER_CONNECTION_LOST');
      expect(connection.close).toHaveBeenCalled();
      expect(transport.isConnected()).toBe(false);
    });
  });

  describe('publish', () => {
    it('resolves only after the broker confirms the message', async () => {
      const transport = await connectedTransport();

      const result = track(transport.publish(event()));
      await flush();

      expect(channel.publish).toHaveBeenCalledTimes(1);
      expect(result.state).toBe('pending');

      channel.ack();
      await flush();

      expect(result.state).toBe('resolved');
    });

    it('publishes with the exact exchange, routing key, body, properties and headers', async () => {
      const transport = await connectedTransport();

      const result = track(transport.publish(event()));
      await flush();
      channel.ack();
      await result.promise;

      const [exchange, routingKey, body, options] = channel.publish.mock
        .calls[0] as unknown as [
        string,
        string,
        Buffer,
        Record<string, unknown>,
      ];
      expect(exchange).toBe('libris.events');
      expect(routingKey).toBe('UserProfileUpdated.v1');
      expect(Buffer.isBuffer(body)).toBe(true);
      expect(JSON.parse(body.toString('utf8'))).toEqual({
        eventId: 'e1',
        displayName: PROFILE_SECRET,
      });
      expect(options).toEqual({
        persistent: true,
        mandatory: true,
        contentType: 'application/json',
        contentEncoding: 'utf-8',
        messageId: '0b0f6d2e-6a5c-4a43-a0d1-1f2f6d3c9a11',
        type: 'UserProfileUpdated.v1',
        appId: 'book-catalog-service',
        timestamp: Date.UTC(2026, 0, 2, 3, 4, 5) / 1000,
        headers: {
          'x-event-version': 1,
          'x-aggregate-type': 'UserProfile',
          'x-aggregate-id': '5f8d0d55-7c2e-4a43-9d5e-0a3d7a1f2b10',
        },
      });
    });

    it('keeps the payload out of every message property and header', async () => {
      const transport = await connectedTransport();

      const result = track(transport.publish(event()));
      await flush();
      channel.ack();
      await result.promise;

      const options = channel.publish.mock.calls[0]?.[3];
      expect(JSON.stringify(options)).not.toContain(PROFILE_SECRET);
    });

    it('resolves a routed BookCoverUpdated publish after confirm', async () => {
      const transport = await connectedTransport();
      const result = track(
        transport.publish(
          event({
            eventType: 'BookCoverUpdated.v1',
            aggregateType: 'Book',
          }),
        ),
      );
      await flush();
      channel.ack();
      await flush();
      await expect(result.promise).resolves.toBeUndefined();
    });

    it('rejects an unroutable publish with ROUTING_NO_ROUTE', async () => {
      const transport = await connectedTransport();
      const result = track(transport.publish(event()));
      await flush();
      channel.returnThenAck();
      await flush();
      expectCode(result, 'ROUTING_NO_ROUTE');
    });

    it('rejects an intentionally unbound CoverIssueReported.v1 as ROUTING_NO_ROUTE', async () => {
      const transport = await connectedTransport();
      const result = track(
        transport.publish(
          event({
            id: '0b0f6d2e-6a5c-4a43-a0d1-1f2f6d3c9a22',
            eventType: 'CoverIssueReported.v1',
            aggregateType: 'CoverIssueReport',
            aggregateId: '0b0f6d2e-6a5c-4a43-a0d1-1f2f6d3c9a33',
          }),
        ),
      );
      await flush();
      channel.returnThenAck();
      await flush();
      expectCode(result, 'ROUTING_NO_ROUTE');
    });

    it('publishes one message at a time, in call order', async () => {
      const transport = await connectedTransport();

      const first = track(transport.publish(event({ id: 'first' })));
      const second = track(transport.publish(event({ id: 'second' })));
      await flush();

      expect(channel.publish).toHaveBeenCalledTimes(1);
      expect(first.state).toBe('pending');
      expect(second.state).toBe('pending');

      channel.ack(0);
      await flush();

      expect(first.state).toBe('resolved');
      expect(channel.publish).toHaveBeenCalledTimes(2);
      expect(channel.publish.mock.calls[1]?.[3]).toMatchObject({
        messageId: 'second',
      });
      expect(second.state).toBe('pending');

      channel.ack(1);
      await flush();
      expect(second.state).toBe('resolved');
    });

    it('keeps publishing after a failed publish', async () => {
      const transport = await connectedTransport();

      const failed = track(transport.publish(event()));
      await flush();
      channel.nack(0);
      await flush();
      expectCode(failed, 'PUBLISH_NACK');

      const next = track(transport.publish(event()));
      await flush();
      channel.ack(1);
      await flush();

      expect(next.state).toBe('resolved');
    });

    it('rejects with BROKER_CONNECTION_LOST when never connected', async () => {
      const transport = newTransport();

      const result = track(transport.publish(event()));
      await flush();

      expectCode(result, 'BROKER_CONNECTION_LOST');
    });

    it('rejects with PUBLISH_FAILED for an event that cannot be encoded, without sending', async () => {
      const transport = await connectedTransport();
      const circular: Record<string, unknown> = {};
      circular.self = circular;

      const result = track(
        transport.publish(event({ payload: circular as never })),
      );
      await flush();

      expectCode(result, 'PUBLISH_FAILED');
      expect(channel.publish).not.toHaveBeenCalled();
    });

    it('rejects with PUBLISH_FAILED when sending throws an unrecognised error', async () => {
      const transport = await connectedTransport();
      channel.publish.mockImplementationOnce(() => {
        throw new Error(`boom ${PROFILE_SECRET}`);
      });

      const result = track(transport.publish(event()));
      await flush();

      expectCode(result, 'PUBLISH_FAILED');
    });
  });

  describe('negative acknowledgements and timeouts', () => {
    it('maps a broker nack to PUBLISH_NACK', async () => {
      const transport = await connectedTransport();

      const result = track(transport.publish(event()));
      await flush();
      channel.nack();
      await flush();

      expectCode(result, 'PUBLISH_NACK');
      expect(transport.isConnected()).toBe(true);
    });

    it('maps a missing confirm to PUBLISH_TIMEOUT and never resolves it, even if a late ack arrives', async () => {
      vi.useFakeTimers();
      const transport = await connectedTransport({ publishTimeoutMs: 4000 });

      const result = track(transport.publish(event()));
      await vi.advanceTimersByTimeAsync(3999);
      expect(result.state).toBe('pending');

      await vi.advanceTimersByTimeAsync(1);
      expectCode(result, 'PUBLISH_TIMEOUT');

      channel.ack();
      await flush();
      expectCode(result, 'PUBLISH_TIMEOUT');
    });

    it('does not treat a timeout as a closed connection', async () => {
      vi.useFakeTimers();
      const transport = await connectedTransport();

      const result = track(transport.publish(event()));
      await vi.advanceTimersByTimeAsync(4000);

      expectCode(result, 'PUBLISH_TIMEOUT');
      expect(transport.isConnected()).toBe(true);
      expect(connection.close).not.toHaveBeenCalled();
    });

    it('never resolves an unconfirmed publish', async () => {
      vi.useFakeTimers();
      const transport = await connectedTransport();

      const result = track(transport.publish(event()));
      await vi.advanceTimersByTimeAsync(60_000);

      expect(result.state).not.toBe('resolved');
    });
  });

  describe('channel and connection failures', () => {
    it('maps a channel closing during publish to BROKER_CHANNEL_CLOSED', async () => {
      const transport = await connectedTransport();

      const result = track(transport.publish(event()));
      await flush();
      channel.closeFromBroker();
      await flush();

      expectCode(result, 'BROKER_CHANNEL_CLOSED');
      expect(transport.isConnected()).toBe(false);
      expect(connection.close).toHaveBeenCalled();
    });

    it('keeps reporting BROKER_CHANNEL_CLOSED until connect() is called again', async () => {
      const transport = await connectedTransport();
      channel.closeFromBroker();
      await flush();

      const result = track(transport.publish(event()));
      await flush();

      expectCode(result, 'BROKER_CHANNEL_CLOSED');
      expect(channel.publish).not.toHaveBeenCalled();
    });

    it('maps connection loss during publish to BROKER_CONNECTION_LOST, not a channel closure', async () => {
      const transport = await connectedTransport();

      const result = track(transport.publish(event()));
      await flush();
      connection.drop();
      await flush();

      expectCode(result, 'BROKER_CONNECTION_LOST');
      expect(transport.isConnected()).toBe(false);
    });

    it('rejects later publishes with BROKER_CONNECTION_LOST after the connection is lost', async () => {
      const transport = await connectedTransport();
      connection.drop();
      await flush();

      const result = track(transport.publish(event()));
      await flush();

      expectCode(result, 'BROKER_CONNECTION_LOST');
      expect(channel.publish).not.toHaveBeenCalled();
    });

    it('tolerates duplicate connection and channel notifications', async () => {
      const transport = await connectedTransport();

      connection.drop();
      connection.emit('error', new Error('again'));
      connection.emit('close');
      channel.emit('close');
      channel.emit('error', new Error('again'));
      await flush();

      expect(connection.close).toHaveBeenCalledTimes(1);
      expect(
        logged.filter(([message]) => String(message).includes('lost')),
      ).toHaveLength(1);
      expect(transport.isConnected()).toBe(false);
    });

    it('ignores notifications from an abandoned connection once a new one is in use', async () => {
      const transport = await connectedTransport();
      const first = connection;
      first.drop();
      await flush();

      const second = new FakeConnection();
      connectMock.mockResolvedValue(second as never);
      await transport.connect();

      first.emit('close');
      first.channel.emit('close');
      await flush();

      expect(transport.isConnected()).toBe(true);
    });

    it('can reconnect after connection loss when connect() is called again', async () => {
      const transport = await connectedTransport();
      connection.drop();
      await flush();
      expect(transport.isConnected()).toBe(false);

      const second = new FakeConnection();
      connectMock.mockResolvedValue(second as never);
      await transport.connect();

      expect(connectMock).toHaveBeenCalledTimes(2);
      expect(transport.isConnected()).toBe(true);
      expect(second.createConfirmChannel).toHaveBeenCalledTimes(1);
      expect(second.channel.assertExchange).toHaveBeenCalledWith(
        'libris.events',
        'topic',
        { durable: true, autoDelete: false },
      );

      const result = track(transport.publish(event()));
      await flush();
      second.channel.ack();
      await flush();

      expect(result.state).toBe('resolved');
      expect(channel.publish).not.toHaveBeenCalled();
    });

    it('can reconnect after a channel closure when connect() is called again', async () => {
      const transport = await connectedTransport();
      channel.closeFromBroker();
      await flush();

      const second = new FakeConnection();
      connectMock.mockResolvedValue(second as never);
      await transport.connect();

      expect(transport.isConnected()).toBe(true);
      expect(connectMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('broker blocked', () => {
    it('rejects publishes with BROKER_BLOCKED while blocked, without sending', async () => {
      const transport = await connectedTransport();
      connection.emit('blocked', `low on memory ${PROFILE_SECRET}`);

      const result = track(transport.publish(event()));
      await flush();

      expectCode(result, 'BROKER_BLOCKED');
      expect(channel.publish).not.toHaveBeenCalled();
      expect(transport.isConnected()).toBe(true);
    });

    it('fails an in-flight publish with BROKER_BLOCKED when the broker blocks', async () => {
      const transport = await connectedTransport();

      const result = track(transport.publish(event()));
      await flush();
      connection.emit('blocked', 'low on memory');
      await flush();

      expectCode(result, 'BROKER_BLOCKED');
    });

    it('publishes again after the broker unblocks', async () => {
      const transport = await connectedTransport();
      connection.emit('blocked', 'low on memory');
      connection.emit('unblocked');

      const result = track(transport.publish(event()));
      await flush();
      channel.ack();
      await flush();

      expect(result.state).toBe('resolved');
    });

    it('handles duplicate blocked notifications once', async () => {
      await connectedTransport();

      connection.emit('blocked', 'a');
      connection.emit('blocked', 'b');
      connection.emit('unblocked');
      connection.emit('unblocked');

      expect(logged).toHaveLength(2);
    });
  });

  describe('backpressure', () => {
    it('does not treat publish() returning false as a failure', async () => {
      const transport = await connectedTransport();
      channel.publishResult = false;

      const result = track(transport.publish(event()));
      await flush();
      expect(result.state).toBe('pending');

      channel.ack();
      await flush();

      expect(result.state).toBe('resolved');
    });

    it('waits for drain before sending the next message', async () => {
      const transport = await connectedTransport();
      channel.publishResult = false;

      const first = track(transport.publish(event({ id: 'first' })));
      await flush();
      channel.ack(0);
      await flush();
      expect(first.state).toBe('resolved');

      channel.publishResult = true;
      const second = track(transport.publish(event({ id: 'second' })));
      await flush();

      expect(channel.publish).toHaveBeenCalledTimes(1);
      expect(second.state).toBe('pending');

      channel.emit('drain');
      await flush();

      expect(channel.publish).toHaveBeenCalledTimes(2);
      channel.ack(1);
      await flush();
      expect(second.state).toBe('resolved');
    });

    it('fails with BROKER_CHANNEL_CLOSED when the channel closes while waiting for drain', async () => {
      const transport = await connectedTransport();
      channel.publishResult = false;

      const first = track(transport.publish(event({ id: 'first' })));
      await flush();
      channel.ack(0);
      await flush();
      expect(first.state).toBe('resolved');

      const second = track(transport.publish(event({ id: 'second' })));
      await flush();
      expect(second.state).toBe('pending');

      channel.closeFromBroker();
      await flush();

      expectCode(second, 'BROKER_CHANNEL_CLOSED');
      expect(channel.publish).toHaveBeenCalledTimes(1);
    });

    it('fails with BROKER_CONNECTION_LOST when the connection drops while waiting for drain', async () => {
      const transport = await connectedTransport();
      channel.publishResult = false;

      const first = track(transport.publish(event({ id: 'first' })));
      await flush();
      channel.ack(0);
      await flush();

      const second = track(transport.publish(event({ id: 'second' })));
      await flush();
      connection.drop();
      await flush();

      expectCode(second, 'BROKER_CONNECTION_LOST');
      expect(first.state).toBe('resolved');
    });

    it('does not hang forever waiting for drain', async () => {
      vi.useFakeTimers();
      const transport = await connectedTransport();
      channel.publishResult = false;

      const first = track(transport.publish(event({ id: 'first' })));
      await vi.advanceTimersByTimeAsync(0);
      channel.ack(0);
      await vi.advanceTimersByTimeAsync(0);
      expect(first.state).toBe('resolved');

      const second = track(transport.publish(event({ id: 'second' })));
      await vi.advanceTimersByTimeAsync(4000);

      expectCode(second, 'PUBLISH_TIMEOUT');
      expect(channel.publish).toHaveBeenCalledTimes(1);
    });
  });

  describe('close', () => {
    it('closes the channel and the connection', async () => {
      const transport = await connectedTransport();

      await transport.close();

      expect(channel.close).toHaveBeenCalledTimes(1);
      expect(connection.close).toHaveBeenCalledTimes(1);
      expect(transport.isConnected()).toBe(false);
    });

    it('is idempotent', async () => {
      const transport = await connectedTransport();

      await transport.close();
      await transport.close();
      await Promise.all([transport.close(), transport.close()]);

      expect(channel.close).toHaveBeenCalledTimes(1);
      expect(connection.close).toHaveBeenCalledTimes(1);
    });

    it('is safe when never connected', async () => {
      const transport = newTransport();

      await expect(transport.close()).resolves.toBeUndefined();
      await expect(transport.close()).resolves.toBeUndefined();
    });

    it('is safe after a partial connection failure', async () => {
      connection.createConfirmChannel.mockRejectedValue(
        new Error('no channel'),
      );
      const transport = newTransport();
      const result = track(transport.connect());
      await flush();
      expect(result.state).toBe('rejected');

      await expect(transport.close()).resolves.toBeUndefined();
      await expect(transport.close()).resolves.toBeUndefined();
      expect(transport.isConnected()).toBe(false);
    });

    it('never rejects, even if closing throws', async () => {
      const transport = await connectedTransport();
      channel.close.mockRejectedValue(new Error('already closed'));
      connection.close.mockImplementation(() => {
        throw new Error('already closed');
      });

      await expect(transport.close()).resolves.toBeUndefined();
    });

    it('does not wait longer than the shutdown timeout for a stuck close', async () => {
      vi.useFakeTimers();
      const transport = await connectedTransport({ shutdownTimeoutMs: 3000 });
      connection.close.mockReturnValue(new Promise(() => undefined));

      const closing = track(transport.close());
      await vi.advanceTimersByTimeAsync(2999);
      expect(closing.state).toBe('pending');

      await vi.advanceTimersByTimeAsync(1);
      expect(closing.state).toBe('resolved');
    });

    it('fails an in-flight publish', async () => {
      const transport = await connectedTransport();
      const result = track(transport.publish(event()));
      await flush();

      await transport.close();

      expectCode(result, 'BROKER_CONNECTION_LOST');
    });

    it('aborts a connect() in progress and closes the late connection', async () => {
      let openLate: (value: unknown) => void = () => undefined;
      connectMock.mockReturnValue(
        new Promise((resolve) => {
          openLate = resolve;
        }) as never,
      );
      const transport = newTransport();
      const connecting = track(transport.connect());
      await flush();

      await transport.close();
      expectCode(connecting, 'BROKER_CONNECTION_LOST');

      openLate(connection);
      await flush();

      expect(connection.close).toHaveBeenCalled();
      expect(connection.createConfirmChannel).not.toHaveBeenCalled();
      expect(transport.isConnected()).toBe(false);
    });

    it('can connect again after close()', async () => {
      const transport = await connectedTransport();
      await transport.close();

      const second = new FakeConnection();
      connectMock.mockResolvedValue(second as never);
      await transport.connect();

      expect(transport.isConnected()).toBe(true);
    });
  });

  describe('error and log sanitisation', () => {
    const assertSanitised = (tracked: Tracked) => {
      const error = tracked.error as OutboxPublishError;
      expect(error).toBeInstanceOf(OutboxPublishError);
      expect(error.message).toBe(error.code);
      expect(error.cause).toBeUndefined();
      const exposed = JSON.stringify({
        message: error.message,
        code: error.code,
        name: error.name,
        own: Object.getOwnPropertyNames(error),
      });
      for (const secret of [
        SECRET_USER,
        SECRET_PASSWORD,
        RABBITMQ_URL,
        PROFILE_SECRET,
        'rabbit.internal',
      ]) {
        expect(exposed).not.toContain(secret);
        expect(String(error.stack ?? '')).not.toContain(secret);
      }
    };

    it('exposes only an allowlisted code for connect failures', async () => {
      connectMock.mockRejectedValue(
        Object.assign(new Error(`ECONNREFUSED ${RABBITMQ_URL}`), {
          code: 'ECONNREFUSED',
        }),
      );
      const transport = newTransport();

      const result = track(transport.connect());
      await flush();

      assertSanitised(result);
    });

    it('exposes only an allowlisted code for publish failures', async () => {
      const transport = await connectedTransport();
      channel.publish.mockImplementationOnce(() => {
        throw new Error(`broker said ${RABBITMQ_URL} ${PROFILE_SECRET}`);
      });

      const failed = track(transport.publish(event()));
      await flush();
      assertSanitised(failed);

      const lost = track(transport.publish(event()));
      await flush();
      channel.nack(0);
      connection.drop();
      await flush();
      assertSanitised(lost);
    });

    it('never logs credentials, the URL, payload data or raw errors', async () => {
      const transport = await connectedTransport();
      const result = track(transport.publish(event()));
      await flush();
      connection.emit('blocked', `memory alarm ${PROFILE_SECRET}`);
      connection.emit('unblocked');
      await flush();
      connection.drop();
      await flush();
      expect(result.state).toBe('rejected');

      expect(logged.length).toBeGreaterThan(0);
      const everything = JSON.stringify(logged);
      for (const secret of [
        SECRET_USER,
        SECRET_PASSWORD,
        RABBITMQ_URL,
        'rabbit.internal',
        PROFILE_SECRET,
        'ECONNRESET',
        'stack',
      ]) {
        expect(everything).not.toContain(secret);
      }
    });
  });
});
