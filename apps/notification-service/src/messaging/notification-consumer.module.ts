import { Module } from '@nestjs/common';

import { NotificationsModule } from '../notifications/notifications.module.js';
import { NotificationConsumerService } from './notification-consumer.service.js';
import { NotificationConsumerSettings } from './notification-consumer.settings.js';

@Module({
  imports: [NotificationsModule],
  providers: [NotificationConsumerSettings, NotificationConsumerService],
})
export class NotificationConsumerModule {}
