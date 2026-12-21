import { Module } from '@nestjs/common';

import { FriendshipModule } from '../friendship/friendship.module.js';
import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { UserServiceModule } from '../user-service/user-service.module.js';
import { ActivityAccessService } from './activity-access.service.js';
import { EngagementController } from './engagement.controller.js';
import { EngagementService } from './engagement.service.js';
import { EngagementSettings } from './engagement.settings.js';

@Module({
  imports: [PrismaModule, FriendshipModule, OutboxWriterModule, UserServiceModule],
  controllers: [EngagementController],
  providers: [ActivityAccessService, EngagementService, EngagementSettings],
  exports: [ActivityAccessService, EngagementService],
})
export class EngagementModule {}
