import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PermanentEventError,
  TransientEventError,
  USER_REGISTERED_ROUTING_KEY,
} from '../events/registration-events.js';
import {
  ORIGINAL_ROUTING_KEY_HEADER,
  RegistrationConsumerService,
  classifyProvisioningError,
  reconnectDelayMs,
  resolveDispatchRoutingKey,
} from './registration-consumer.service.js';

vi.mock('amqplib', () => ({ connect: vi.fn() }));

import { connect } from 'amqplib';
import { Prisma } from '../generated/prisma/client.js';

const connectMock = vi.mocked(connect);

const BASE_SETTINGS = {
  enabled: true,
  rabbitUrl: 'amqp://localhost',
  exchange: 'libris.events',
  heartbeat: 30,
  queue: 'user-service.profile-provisioning',
  dlq: 'user-service.profile-provisioning.dlq',
  prefetch: 10,
  maxRetries: 2,
  reconnectBaseDelayMs: 100,
  reconnectMaxDelayMs: 400,
  shutdownTimeoutMs: 1_000,
};

const EVENT_ID = '0192f5a0-0000-7000-8000-000000000099';
const USER_ID = '0192f5a0-0000-7000-8000-000000000001';

describe('RegistrationConsumerService message handling', () => {
  const settings = { ...BASE_SETTINGS };
  const provisioning = {
    handleUserRegistered: vi.fn(),
  };
  const channel = {
    ack: vi.fn(),
    nack: vi.fn(),
    sendToQueue: vi.fn(),
  };
  let service: RegistrationConsumerService;

  beforeEach(() => {
    vi.clearAllMocks();
    channel.ack.mockReset();
    channel.nack.mockReset();
    channel.sendToQueue.mockReset();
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
    service = new RegistrationConsumerService(
      settings as never,
      provisioning as never,
    );
    service.enableForTests();
    (service as unknown as { channel: typeof channel }).channel = channel;
  });

  function payload(overrides: Record<string, unknown> = {}) {
    return {
      eventId: EVENT_ID,
      eventType: USER_REGISTERED_ROUTING_KEY,
      eventVersion: 1,
      occurredAt: '2026-01-01T00:00:00.000Z',
      producer: 'auth-service',
      aggregateType: 'User',
      aggregateId: USER_ID,
      userId: USER_ID,
      ...overrides,
    };
  }

  function message(overrides: {
    routingKey?: string;
    content?: object;
    headers?: Record<string, unknown>;
    type?: string;
  } = {}) {
    return {
      content: Buffer.from(
        JSON.stringify(overrides.content ?? payload()),
      ),
      fields: {
        routingKey: overrides.routingKey ?? USER_REGISTERED_ROUTING_KEY,
      },
      properties: {
        messageId: EVENT_ID,
        type: overrides.type ?? USER_REGISTERED_ROUTING_KEY,
        contentType: 'application/json',
        appId: 'auth-service',
        timestamp: 1_700_000_000,
        headers: overrides.headers ?? {},
      },
    };
  }

  it('acks only after successful database processing', async () => {
    const order: string[] = [];
    provisioning.handleUserRegistered.mockImplementation(async () => {
      order.push('db');
    });
    channel.ack.mockImplementation(() => {
      order.push('ack');
    });

    await service.onMessage(message() as never);

    expect(order).toEqual(['db', 'ack']);
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('dead-letters permanent invalid payloads without requeue', async () => {
    await service.onMessage(
      message({
        content: { ...payload(), eventId: 'not-a-uuid' },
      }) as never,
    );
    expect(provisioning.handleUserRegistered).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('retries transient failures with durable republish then acks original', async () => {
    provisioning.handleUserRegistered.mockRejectedValue(
      new TransientEventError('db down'),
    );

    await service.onMessage(message() as never);

    expect(channel.sendToQueue).toHaveBeenCalledWith(
      settings.queue,
      expect.any(Buffer),
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-retry-count': 1,
          [ORIGINAL_ROUTING_KEY_HEADER]: USER_REGISTERED_ROUTING_KEY,
        }),
      }),
      expect.any(Function),
    );
    expect(channel.ack).toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('dead-letters after max retries without unbounded requeue', async () => {
    provisioning.handleUserRegistered.mockRejectedValue(
      new TransientEventError('db down'),
    );
    await service.onMessage(
      message({ headers: { 'x-retry-count': 2 } }) as never,
    );
    expect(channel.sendToQueue).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('dead-letters PermanentEventError immediately', async () => {
    provisioning.handleUserRegistered.mockRejectedValue(
      new PermanentEventError('bad event'),
    );
    await service.onMessage(message() as never);
    expect(channel.sendToQueue).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
  });

  it('restores routing identity on retry-queue delivery', async () => {
    provisioning.handleUserRegistered.mockResolvedValue(undefined);
    await service.onMessage(
      message({
        routingKey: settings.queue,
        headers: {
          'x-retry-count': 1,
          [ORIGINAL_ROUTING_KEY_HEADER]: USER_REGISTERED_ROUTING_KEY,
        },
      }) as never,
    );
    expect(provisioning.handleUserRegistered).toHaveBeenCalled();
    expect(channel.ack).toHaveBeenCalled();
  });

  it('dead-letters when retry republish fails instead of requeueing', async () => {
    provisioning.handleUserRegistered.mockRejectedValue(new Error('db down'));
    channel.sendToQueue.mockImplementation(() => {
      throw new Error('broker unavailable');
    });
    await service.onMessage(message() as never);
    expect(channel.nack).toHaveBeenCalledWith(expect.anything(), false, false);
    expect(channel.ack).not.toHaveBeenCalled();
  });
});

describe('classifyProvisioningError', () => {
  it('classifies permanent and transient errors', () => {
    expect(classifyProvisioningError(new PermanentEventError('x'))).toBe(
      'permanent',
    );
    expect(classifyProvisioningError(new TransientEventError('x'))).toBe(
      'transient',
    );
    expect(
      classifyProvisioningError(
        new Prisma.PrismaClientKnownRequestError('x', {
          code: 'P1001',
          clientVersion: 'test',
        }),
      ),
    ).toBe('transient');
    expect(classifyProvisioningError(new Error('mystery'))).toBe('transient');
  });
});

describe('resolveDispatchRoutingKey', () => {
  it('prefers fields.routingKey, then header, then allowlisted type', () => {
    expect(
      resolveDispatchRoutingKey({
        fields: { routingKey: USER_REGISTERED_ROUTING_KEY },
        properties: { headers: {}, type: USER_REGISTERED_ROUTING_KEY },
      } as never),
    ).toBe(USER_REGISTERED_ROUTING_KEY);

    expect(
      resolveDispatchRoutingKey({
        fields: { routingKey: 'user-service.profile-provisioning' },
        properties: {
          headers: {
            [ORIGINAL_ROUTING_KEY_HEADER]: USER_REGISTERED_ROUTING_KEY,
          },
        },
      } as never),
    ).toBe(USER_REGISTERED_ROUTING_KEY);

    expect(
      resolveDispatchRoutingKey({
        fields: { routingKey: 'user-service.profile-provisioning' },
        properties: {
          headers: {},
          type: USER_REGISTERED_ROUTING_KEY,
        },
      } as never),
    ).toBe(USER_REGISTERED_ROUTING_KEY);

    expect(
      resolveDispatchRoutingKey({
        fields: { routingKey: 'user-service.profile-provisioning' },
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

describe('RegistrationConsumerService reconnection and shutdown', () => {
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
  const provisioning = {
    handleUserRegistered: vi.fn(),
  };

  let service: RegistrationConsumerService;
  let connection: FakeConnection;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    connection = new FakeConnection();
    connectMock.mockReset();
    connectMock.mockResolvedValue(connection as never);
    provisioning.handleUserRegistered.mockResolvedValue(undefined);
    service = new RegistrationConsumerService(
      settings as never,
      provisioning as never,
    );
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    vi.useRealTimers();
  });

  async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 20; i += 1) {
      await Promise.resolve();
    }
  }

  function registeredMessage() {
    return {
      content: Buffer.from(
        JSON.stringify({
          eventId: EVENT_ID,
          eventType: USER_REGISTERED_ROUTING_KEY,
          eventVersion: 1,
          occurredAt: '2026-01-01T00:00:00.000Z',
          producer: 'auth-service',
          aggregateType: 'User',
          aggregateId: USER_ID,
          userId: USER_ID,
        }),
      ),
      fields: { routingKey: USER_REGISTERED_ROUTING_KEY },
      properties: {
        messageId: EVENT_ID,
        contentType: 'application/json',
        headers: {},
      },
    };
  }

  it('does not connect when disabled', async () => {
    const disabled = new RegistrationConsumerService(
      { ...settings, enabled: false } as never,
      provisioning as never,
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

  it('reconnects after unexpected connection closure and reasserts topology', async () => {
    await service.onModuleInit();
    await flushMicrotasks();

    const second = new FakeConnection();
    connectMock.mockResolvedValueOnce(second as never);
    connection.emit('close');
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(400);
    await flushMicrotasks();

    expect(connectMock).toHaveBeenCalledTimes(2);
    expect(second.channel.assertExchange).toHaveBeenCalled();
    expect(second.channel.assertQueue).toHaveBeenCalled();
    expect(second.channel.bindQueue).toHaveBeenCalled();
    expect(second.channel.consume).toHaveBeenCalledTimes(1);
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

    expect(connectMock).toHaveBeenCalledTimes(1);
    expect(connection.channel.consume).toHaveBeenCalledTimes(1);
  });

  it('waits for an in-flight handler before closing the channel on shutdown', async () => {
    await service.onModuleInit();
    await flushMicrotasks();

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    provisioning.handleUserRegistered.mockImplementation(() => gate);

    service.dispatchMessageForTests(registeredMessage() as never);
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
    const local = new RegistrationConsumerService(
      { ...settings, shutdownTimeoutMs: 300 } as never,
      provisioning as never,
    );
    connectMock.mockResolvedValue(connection as never);
    await local.onModuleInit();
    await flushMicrotasks();

    provisioning.handleUserRegistered.mockImplementation(
      () => new Promise(() => undefined),
    );
    local.dispatchMessageForTests(registeredMessage() as never);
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
});
