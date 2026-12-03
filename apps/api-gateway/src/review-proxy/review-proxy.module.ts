import { Module } from '@nestjs/common';

import { ReviewProxyController } from './review-proxy.controller.js';
import { ReviewProxyService } from './review-proxy.service.js';
import { ReviewProxySettings } from './review-proxy.settings.js';

@Module({
  controllers: [ReviewProxyController],
  providers: [ReviewProxySettings, ReviewProxyService],
})
export class ReviewProxyModule {}
