import { Module } from '@nestjs/common';

import { AuthProxyController } from './auth-proxy.controller.js';
import { AuthProxyService } from './auth-proxy.service.js';
import { AuthProxySettings } from './auth-proxy.settings.js';

@Module({
  controllers: [AuthProxyController],
  providers: [AuthProxySettings, AuthProxyService],
})
export class AuthProxyModule {}
