import { Module } from '@nestjs/common';

import { NotificationProxyController } from './notification-proxy.controller.js';
import { NotificationProxyService } from './notification-proxy.service.js';
import { NotificationProxySettings } from './notification-proxy.settings.js';

@Module({
  controllers: [NotificationProxyController],
  providers: [NotificationProxySettings, NotificationProxyService],
})
export class NotificationProxyModule {}
