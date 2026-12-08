import { Module } from '@nestjs/common';

import { RecommendationsModule } from '../recommendations/recommendations.module.js';
import { RecommendationCacheInvalidationService } from './recommendation-cache-invalidation.service.js';
import { RecommendationConsumerService } from './recommendation-consumer.service.js';
import { RecommendationConsumerSettings } from './recommendation-consumer.settings.js';

@Module({
  imports: [RecommendationsModule],
  providers: [
    RecommendationConsumerSettings,
    RecommendationCacheInvalidationService,
    RecommendationConsumerService,
  ],
})
export class RecommendationConsumerModule {}