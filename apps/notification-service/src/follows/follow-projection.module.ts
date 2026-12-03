import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module.js';
import { FollowProjectionService } from './follow-projection.service.js';

@Module({
  imports: [PrismaModule],
  providers: [FollowProjectionService],
  exports: [FollowProjectionService],
})
export class FollowProjectionModule {}
