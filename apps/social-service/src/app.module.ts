import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';

import { AuthModule } from './auth/auth.module.js';
import { BookCatalogModule } from './book-catalog/book-catalog.module.js';
import { envFilePaths } from './config/env-file-paths.js';
import { envValidationSchema } from './config/env.validation.js';
import { FollowModule } from './follow/follow.module.js';
import { FriendshipModule } from './friendship/friendship.module.js';
import { HealthController } from './health/health.controller.js';
import { ActivityConsumerModule } from './messaging/activity-consumer.module.js';
import { OutboxPublisherModule } from './outbox/outbox-publisher.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SocialModule } from './social/social.module.js';
import { UserServiceModule } from './user-service/user-service.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: envFilePaths,
      validationSchema: envValidationSchema,
    }),
    PrismaModule,
    AuthModule,
    UserServiceModule,
    BookCatalogModule,
    FollowModule,
    FriendshipModule,
    SocialModule,
    ActivityConsumerModule,
    OutboxPublisherModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
  ],
})
export class AppModule {}