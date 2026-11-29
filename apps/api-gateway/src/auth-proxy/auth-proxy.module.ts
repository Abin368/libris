import { Module } from '@nestjs/common';

import { RateLimitModule } from '../rate-limit/rate-limit.module.js';
import { AuthProxyController } from './auth-proxy.controller.js';
import { AuthProxyService } from './auth-proxy.service.js';
import { AuthProxySettings } from './auth-proxy.settings.js';

@Module({
  imports: [RateLimitModule],
  controllers: [AuthProxyController],
  providers: [AuthProxySettings, AuthProxyService],
})
export class AuthProxyModule {}
