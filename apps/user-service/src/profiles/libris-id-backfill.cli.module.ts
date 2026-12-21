import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { envFilePaths } from '../config/env-file-paths.js';
import { envValidationSchema } from '../config/env.validation.js';
import { BlocksModule } from '../blocks/blocks.module.js';
import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { LibrisIdAllocator } from './libris-id.allocator.js';
import { LibrisIdBackfillService } from './libris-id-backfill.service.js';
import { ProfilesService } from './profiles.service.js';

/**
 * Minimal Nest application context for the Libris ID backfill CLI.
 *
 * Provides configuration, Prisma, ProfilesService, the Libris ID allocator,
 * and the backfill service. `OutboxWriterModule` is included only because
 * `ProfilesService` injects the transaction-scoped writer; the backfill path
 * does not publish to RabbitMQ. `BlocksModule` is included because
 * `ProfilesService` injects the local block projection.
 *
 * `AppModule`, `RegistrationConsumerModule`, and outbox publisher/transport
 * modules are omitted so the CLI cannot start consumers, publishers, or other
 * background workers.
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
    BlocksModule,
  ],
  providers: [LibrisIdAllocator, ProfilesService, LibrisIdBackfillService],
})
export class LibrisIdBackfillCliModule {}
