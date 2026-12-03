import { Module } from '@nestjs/common';

import { BookCatalogModule } from '../book-catalog/book-catalog.module.js';
import { FollowModule } from '../follow/follow.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { UserServiceModule } from '../user-service/user-service.module.js';
import { ActivitiesService } from './activities.service.js';
import { SocialController } from './social.controller.js';

@Module({
  imports: [PrismaModule, FollowModule, UserServiceModule, BookCatalogModule],
  controllers: [SocialController],
  providers: [ActivitiesService],
  exports: [ActivitiesService],
})
export class SocialModule {}