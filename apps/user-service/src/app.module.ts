import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { AuthModule } from './auth/auth.module.js';
import { envFilePaths } from './config/env-file-paths.js';
import { envValidationSchema } from './config/env.validation.js';
import { HealthController } from './health/health.controller.js';
import { OutboxPublisherModule } from './outbox/outbox-publisher.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { BlockProjectionConsumerModule } from './messaging/block-projection-consumer.module.js';
import { RegistrationConsumerModule } from './messaging/registration-consumer.module.js';
import { ProfilesModule } from './profiles/profiles.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: envFilePaths,
      validationSchema: envValidationSchema,
    }),
    PrismaModule,
    AuthModule,
    ProfilesModule,
    // Starts itself only when OUTBOX_PUBLISHER_ENABLED=true.
    OutboxPublisherModule,
    // Starts itself only when PROFILE_PROVISIONING_CONSUMER_ENABLED=true.
    RegistrationConsumerModule,
    // Starts itself only when BLOCK_PROJECTION_CONSUMER_ENABLED=true.
    BlockProjectionConsumerModule,
  ],
  controllers: [HealthController],
  providers: [
    // Global so it also applies when the app is built from AppModule in tests.
    // It only validates parameters that declare a schema (@Body({ schema })).
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
  ],
})
export class AppModule {}
