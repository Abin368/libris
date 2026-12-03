import {
  type BeforeApplicationShutdown,
  Injectable,
  type OnModuleDestroy,
  Module,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { connect } from 'amqplib';

import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxPublisherModule } from './outbox-publisher.module.js';
import { OutboxPublisherService } from './outbox-publisher.service.js';

vi.mock('amqplib', () => ({ connect: vi.fn() }));

const config = (enabled: boolean) => ({
  OUTBOX_PUBLISHER_ENABLED: enabled,
  RABBITMQ_URL: 'amqp://user:pw@localhost:5672',
  RABBITMQ_EXCHANGE: 'libris.events',
  OUTBOX_POLL_INTERVAL_MS: 1000,
  OUTBOX_BATCH_SIZE: 50,
  OUTBOX_LEASE_MS: 30_000,
  OUTBOX_MAX_RETRIES: 10,
  OUTBOX_RETRY_BASE_DELAY_MS: 1000,
  OUTBOX_RETRY_MAX_DELAY_MS: 60_000,
  OUTBOX_CONNECT_TIMEOUT_MS: 5000,
  OUTBOX_PUBLISH_TIMEOUT_MS: 5000,
  OUTBOX_RECONNECT_BASE_DELAY_MS: 1000,
  OUTBOX_RECONNECT_MAX_DELAY_MS: 30_000,
  OUTBOX_SHUTDOWN_TIMEOUT_MS: 10_000,
  RABBITMQ_HEARTBEAT_SEC: 30,
});

const buildModule = async (enabled: boolean) => {
  const prisma = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    $executeRaw: vi.fn().mockResolvedValue(1),
  };
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [() => config(enabled)],
      }),
      OutboxPublisherModule,
    ],
  })
    .overrideProvider(PrismaService)
    .useValue(prisma)
    .compile();
  return { moduleRef, prisma };
};

describe('OutboxPublisherModule', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('wires the publisher with its dependencies', async () => {
    const { moduleRef } = await buildModule(false);

    expect(moduleRef.get(OutboxPublisherService)).toBeInstanceOf(
      OutboxPublisherService,
    );
    await moduleRef.close();
  }, 30_000);

  it('does nothing at all at bootstrap when disabled', async () => {
    vi.useFakeTimers();
    const { moduleRef, prisma } = await buildModule(false);

    await moduleRef.init();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(connect).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
    await moduleRef.close();
  });

  it('starts from the bootstrap hook without connecting or querying during bootstrap', async () => {
    vi.useFakeTimers();
    const { moduleRef, prisma } = await buildModule(true);

    await moduleRef.init();

    // Armed, but nothing has run: bootstrap did not wait for RabbitMQ or PostgreSQL.
    expect(vi.getTimerCount()).toBe(1);
    expect(connect).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();

    await moduleRef.close();
    expect(vi.getTimerCount()).toBe(0);
  });
});

/**
 * Documents the Nest behaviour the publisher's shutdown design relies on: every
 * module's `onModuleDestroy` (where PrismaService disconnects) runs before any
 * `beforeApplicationShutdown`, and a dependent module is destroyed before the
 * module it imports.
 */
describe('Nest shutdown hook order', () => {
  it('destroys a dependent module before its dependency, and both before beforeApplicationShutdown', async () => {
    const order: string[] = [];

    @Injectable()
    class DependencyService implements OnModuleDestroy {
      onModuleDestroy() {
        order.push('dependency.onModuleDestroy');
      }
    }
    @Module({ providers: [DependencyService], exports: [DependencyService] })
    class DependencyModule {}

    @Injectable()
    class DependentService
      implements OnModuleDestroy, BeforeApplicationShutdown
    {
      async onModuleDestroy() {
        await Promise.resolve();
        order.push('dependent.onModuleDestroy');
      }
      beforeApplicationShutdown() {
        order.push('dependent.beforeApplicationShutdown');
      }
    }
    @Module({ imports: [DependencyModule], providers: [DependentService] })
    class DependentModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [DependentModule],
    }).compile();
    await moduleRef.init();
    await moduleRef.close();

    expect(order).toEqual([
      'dependent.onModuleDestroy',
      'dependency.onModuleDestroy',
      'dependent.beforeApplicationShutdown',
    ]);
  });
});
