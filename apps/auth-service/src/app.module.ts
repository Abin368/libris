import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { envFilePaths } from './config/env-file-paths.js';
import { envValidationSchema } from './config/env.validation.js';
import { OutboxPublisherModule } from './outbox/outbox-publisher.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: envFilePaths,
      validationSchema: envValidationSchema,
    }),
    PrismaModule,
    AuthModule,
    // Starts itself only when OUTBOX_PUBLISHER_ENABLED=true.
    OutboxPublisherModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Global so it also applies when the app is built from AppModule in tests.
    // It only validates parameters that declare a schema (`@Body({ schema })`).
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
  ],
})
export class AppModule {}
