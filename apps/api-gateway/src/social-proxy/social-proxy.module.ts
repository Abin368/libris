import { Module } from '@nestjs/common';

import { SocialProxyController } from './social-proxy.controller.js';
import { SocialProxyService } from './social-proxy.service.js';
import { SocialProxySettings } from './social-proxy.settings.js';

@Module({
  controllers: [SocialProxyController],
  providers: [SocialProxySettings, SocialProxyService],
})
export class SocialProxyModule {}