import { Module } from '@nestjs/common';

import { BlocksModule } from '../blocks/blocks.module.js';
import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { LibrisIdAllocator } from './libris-id.allocator.js';
import { LibrisIdBackfillService } from './libris-id-backfill.service.js';
import { ProfilesController } from './profiles.controller.js';
import { ProfilesService } from './profiles.service.js';

/** The authenticated user's own profile (`/profiles/me`). */
@Module({
  imports: [PrismaModule, OutboxWriterModule, BlocksModule],
  controllers: [ProfilesController],
  providers: [LibrisIdAllocator, ProfilesService, LibrisIdBackfillService],
  exports: [ProfilesService, LibrisIdAllocator],
})
export class ProfilesModule {}