import { Module } from '@nestjs/common';

import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { UserServiceModule } from '../user-service/user-service.module.js';
import { FollowService } from './follow.service.js';

@Module({
  imports: [PrismaModule, UserServiceModule, OutboxWriterModule],
  providers: [FollowService],
  exports: [FollowService],
})
export class FollowModule {}
