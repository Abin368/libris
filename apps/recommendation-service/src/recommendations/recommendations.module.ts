import { Module } from '@nestjs/common';

import { BookCatalogModule } from '../book-catalog/book-catalog.module.js';
import { ReadingServiceModule } from '../reading-service/reading-service.module.js';
import { ReviewServiceModule } from '../review-service/review-service.module.js';
import { UserServiceModule } from '../user-service/user-service.module.js';
import { CacheService } from './cache.service.js';
import { RecommendationSettings } from './recommendation.settings.js';
import { RecommendationsController } from './recommendations.controller.js';
import { RecommendationsService } from './recommendations.service.js';

@Module({
  imports: [
    UserServiceModule,
    ReadingServiceModule,
    ReviewServiceModule,
    BookCatalogModule,
  ],
  controllers: [RecommendationsController],
  providers: [RecommendationSettings, CacheService, RecommendationsService],
  exports: [CacheService],
})
export class RecommendationsModule {}