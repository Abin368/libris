import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { envFilePaths } from '../config/env-file-paths.js';
import { envValidationSchema } from '../config/env.validation.js';
import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { UserRegistrationBackfillService } from './user-registration-backfill.service.js';

/**
 * Minimal Nest application context for the existing-user registration backfill.
 *
 * Provides configuration, Prisma, the transaction-scoped outbox writer, and
 * the backfill service. It deliberately omits `AppModule`, `AuthModule`,
 * `OutboxPublisherModule`, and any RabbitMQ transport so the CLI cannot start
 * the background publisher. Confirmed writes still enqueue `UserRegistered.v1`
 * into the outbox; the already-running Auth publisher publishes them later.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: envFilePaths,
      validationSchema: envValidationSchema,
    }),
    PrismaModule,
    OutboxWriterModule,
  ],
  providers: [UserRegistrationBackfillService],
})
export class UserRegistrationBackfillCliModule {}
