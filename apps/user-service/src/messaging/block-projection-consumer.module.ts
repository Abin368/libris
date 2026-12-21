import { Module } from '@nestjs/common';

import { BlocksModule } from '../blocks/blocks.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { BlockProjectionConsumerService } from './block-projection-consumer.service.js';
import { BlockProjectionConsumerSettings } from './block-projection-consumer.settings.js';

@Module({
  imports: [PrismaModule, BlocksModule],
  providers: [BlockProjectionConsumerSettings, BlockProjectionConsumerService],
})
export class BlockProjectionConsumerModule {}
