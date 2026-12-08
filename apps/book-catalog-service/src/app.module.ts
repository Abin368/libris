import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { AuthModule } from './auth/auth.module.js';
import { BooksModule } from './books/books.module.js';
import { envFilePaths } from './config/env-file-paths.js';
import { envValidationSchema } from './config/env.validation.js';
import { GoogleBooksModule } from './google-books/google-books.module.js';
import { HealthModule } from './health/health.module.js';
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
    HealthModule,
    GoogleBooksModule,
    BooksModule,
    // Starts itself only when OUTBOX_PUBLISHER_ENABLED=true.
    OutboxPublisherModule,
  ],
  providers: [
    // Global so it also applies when the app is built from AppModule in tests.
    // It only validates parameters that declare a schema (@Body({ schema }),
    // @Query({ schema }), @Param(..., { schema })).
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
  ],
})
export class AppModule {}
