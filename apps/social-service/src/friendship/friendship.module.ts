import { Module } from '@nestjs/common';

import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { UserServiceModule } from '../user-service/user-service.module.js';
import { BlockQueryService } from './block-query.service.js';
import { FriendQueryService } from './friend-query.service.js';
import { FriendshipController } from './friendship.controller.js';
import { FriendshipService } from './friendship.service.js';

@Module({
  imports: [PrismaModule, UserServiceModule, OutboxWriterModule],
  controllers: [FriendshipController],
  providers: [FriendshipService, BlockQueryService, FriendQueryService],
  exports: [FriendshipService, BlockQueryService, FriendQueryService],
})
export class FriendshipModule {}
