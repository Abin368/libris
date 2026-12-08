import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';

import { AuthModule } from './auth/auth.module.js';
import { envFilePaths } from './config/env-file-paths.js';
import { envValidationSchema } from './config/env.validation.js';
import { HealthController } from './health/health.controller.js';
import { NotificationConsumerModule } from './messaging/notification-consumer.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ServiceAuthModule } from './s2s/service-auth.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: envFilePaths,
      validationSchema: envValidationSchema,
    }),
    PrismaModule,
    AuthModule,
    ServiceAuthModule,
    NotificationsModule,
    NotificationConsumerModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
  ],
})
export class AppModule {}
