import { Module } from '@nestjs/common';

import { RecommendationProxyController } from './recommendation-proxy.controller.js';
import { RecommendationProxyService } from './recommendation-proxy.service.js';
import { RecommendationProxySettings } from './recommendation-proxy.settings.js';

@Module({
  controllers: [RecommendationProxyController],
  providers: [RecommendationProxySettings, RecommendationProxyService],
})
export class RecommendationProxyModule {}
