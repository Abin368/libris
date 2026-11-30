import { Module } from '@nestjs/common';

import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ProfilesController } from './profiles.controller.js';
import { ProfilesService } from './profiles.service.js';

/** The authenticated user's own profile (`/profiles/me`). */
@Module({
  imports: [PrismaModule, OutboxWriterModule],
  controllers: [ProfilesController],
  providers: [ProfilesService],
})
export class ProfilesModule {}
