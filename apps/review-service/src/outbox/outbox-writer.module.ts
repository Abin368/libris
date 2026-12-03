import { Module } from '@nestjs/common';

import { OutboxWriterService } from './outbox-writer.service.js';

/**
 * Transaction-scoped outbox persistence, kept independent of any broker
 * publisher so domain modules remain decoupled from RabbitMQ.
 */
@Module({
  providers: [OutboxWriterService],
  exports: [OutboxWriterService],
})
export class OutboxWriterModule {}
