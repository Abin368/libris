import { Module } from '@nestjs/common';

import { UserProxyController } from './user-proxy.controller.js';
import { UserProxyService } from './user-proxy.service.js';
import { UserProxySettings } from './user-proxy.settings.js';

@Module({
  controllers: [UserProxyController],
  providers: [UserProxySettings, UserProxyService],
})
export class UserProxyModule {}
