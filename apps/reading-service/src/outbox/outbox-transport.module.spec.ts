import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { connect } from 'amqplib';

import { OutboxTransportModule } from './outbox-transport.module.js';
import { OUTBOX_TRANSPORT } from './outbox-transport.js';
import type { OutboxTransport } from './outbox-transport.js';
import { RabbitMqOutboxTransport } from './rabbitmq-outbox-transport.js';

vi.mock('amqplib', () => ({ connect: vi.fn() }));

describe('OutboxTransportModule', () => {
  it('provides the RabbitMQ transport under OUTBOX_TRANSPORT without connecting', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              RABBITMQ_URL: 'amqp://user:pw@localhost:5672',
              RABBITMQ_EXCHANGE: 'libris.events',
              RABBITMQ_HEARTBEAT_SEC: 30,
              OUTBOX_CONNECT_TIMEOUT_MS: 5000,
              OUTBOX_PUBLISH_TIMEOUT_MS: 5000,
              OUTBOX_SHUTDOWN_TIMEOUT_MS: 10_000,
            }),
          ],
        }),
        OutboxTransportModule,
      ],
    }).compile();
    await moduleRef.init();

    const transport = moduleRef.get<OutboxTransport>(OUTBOX_TRANSPORT);

    expect(transport).toBeInstanceOf(RabbitMqOutboxTransport);
    expect(transport).toBe(moduleRef.get(RabbitMqOutboxTransport));
    expect(transport.isConnected()).toBe(false);
    expect(connect).not.toHaveBeenCalled();

    await moduleRef.close();
    expect(connect).not.toHaveBeenCalled();
  }, 30_000);
});
