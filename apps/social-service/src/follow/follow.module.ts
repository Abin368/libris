import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module.js';
import { UserServiceModule } from '../user-service/user-service.module.js';
import { FollowService } from './follow.service.js';

@Module({
  imports: [PrismaModule, UserServiceModule],
  providers: [FollowService],
  exports: [FollowService],
})
export class FollowModule {}