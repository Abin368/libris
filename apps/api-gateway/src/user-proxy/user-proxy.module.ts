import { Module } from '@nestjs/common';

import { RateLimitModule } from '../rate-limit/rate-limit.module.js';
import { UserProxyController } from './user-proxy.controller.js';
import { UserProxyService } from './user-proxy.service.js';
import { UserProxySettings } from './user-proxy.settings.js';

@Module({
  imports: [RateLimitModule],
  controllers: [UserProxyController],
  providers: [UserProxySettings, UserProxyService],
})
export class UserProxyModule {}
