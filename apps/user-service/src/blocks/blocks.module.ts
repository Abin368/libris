import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module.js';
import { BlockProjectionService } from './block-projection.service.js';

@Module({
  imports: [PrismaModule],
  providers: [BlockProjectionService],
  exports: [BlockProjectionService],
})
export class BlocksModule {}
