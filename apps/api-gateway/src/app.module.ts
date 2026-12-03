import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthProxyModule } from './auth-proxy/auth-proxy.module.js';
import { BookCatalogProxyModule } from './book-catalog-proxy/book-catalog-proxy.module.js';
import { envFilePaths } from './config/env-file-paths.js';
import { envValidationSchema } from './config/env.validation.js';
import { ReadingProxyModule } from './reading-proxy/reading-proxy.module.js';
import { NotificationProxyModule } from './notification-proxy/notification-proxy.module.js';
import { RecommendationProxyModule } from './recommendation-proxy/recommendation-proxy.module.js';
import { ReviewProxyModule } from './review-proxy/review-proxy.module.js';
import { SocialProxyModule } from './social-proxy/social-proxy.module.js';
import { UserProxyModule } from './user-proxy/user-proxy.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: envFilePaths,
      validationSchema: envValidationSchema,
    }),
    AuthProxyModule,
    UserProxyModule,
    BookCatalogProxyModule,
    ReadingProxyModule,
    ReviewProxyModule,
    SocialProxyModule,
    RecommendationProxyModule,
    NotificationProxyModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
