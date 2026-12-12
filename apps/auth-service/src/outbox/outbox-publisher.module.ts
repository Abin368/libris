import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module.js';
import { OutboxPublisherSettings } from './outbox-publisher.settings.js';
import { OutboxPublisherService } from './outbox-publisher.service.js';
import { OutboxRepository } from './outbox-repository.js';
import { OutboxRetryPolicy } from './outbox-retry-policy.js';
import { OutboxTransportModule } from './outbox-transport.module.js';

/**
 * The background outbox publisher. Importing this module is enough: the
 * service starts itself from `onApplicationBootstrap`, and only when
 * `OUTBOX_PUBLISHER_ENABLED` is true. Nothing here is needed by other
 * modules, so nothing is exported.
 */
@Module({
  imports: [PrismaModule, OutboxTransportModule],
  providers: [
    OutboxRepository,
    {
      provide: OutboxRetryPolicy,
      useFactory: (settings: OutboxPublisherSettings) =>
        new OutboxRetryPolicy({
          maxRetries: settings.maxRetries,
          baseDelayMs: settings.retryBaseDelayMs,
          maxDelayMs: settings.retryMaxDelayMs,
        }),
      inject: [OutboxPublisherSettings],
    },
    OutboxPublisherService,
  ],
})
export class OutboxPublisherModule {}
