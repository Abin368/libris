import { Module } from '@nestjs/common';

import { FollowProjectionModule } from '../follows/follow-projection.module.js';
import { ServiceAuthModule } from '../s2s/service-auth.module.js';
import { NotificationDeliveryService } from './notification-delivery.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [FollowProjectionModule, ServiceAuthModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationDeliveryService],
  exports: [NotificationsService, NotificationDeliveryService],
})
export class NotificationsModule {}
