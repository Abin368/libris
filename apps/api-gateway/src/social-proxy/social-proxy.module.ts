import { Module } from '@nestjs/common';

import { RateLimitModule } from '../rate-limit/rate-limit.module.js';
import { SocialProxyController } from './social-proxy.controller.js';
import { SocialProxyService } from './social-proxy.service.js';
import { SocialProxySettings } from './social-proxy.settings.js';

@Module({
  imports: [RateLimitModule],
  controllers: [SocialProxyController],
  providers: [SocialProxySettings, SocialProxyService],
})
export class SocialProxyModule {}