import { Module } from '@nestjs/common';

import { OutboxPublisherSettings } from './outbox-publisher.settings.js';
import { OUTBOX_TRANSPORT } from './outbox-transport.js';
import { RabbitMqOutboxTransport } from './rabbitmq-outbox-transport.js';

/**
 * Provides the RabbitMQ outbox transport behind the `OUTBOX_TRANSPORT` token
 * for the publisher orchestrator (Stage 5).
 *
 * Not imported by `AppModule` yet, and deliberately free of lifecycle hooks:
 * constructing the module never connects to RabbitMQ. It relies on the global
 * `ConfigModule` (registered in `AppModule`) for `ConfigService`.
 */
@Module({
  providers: [
    OutboxPublisherSettings,
    RabbitMqOutboxTransport,
    { provide: OUTBOX_TRANSPORT, useExisting: RabbitMqOutboxTransport },
  ],
  exports: [OUTBOX_TRANSPORT, OutboxPublisherSettings],
})
export class OutboxTransportModule {}
