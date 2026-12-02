import { Module } from '@nestjs/common';

import { ReadingProxyController } from './reading-proxy.controller.js';
import { ReadingProxyService } from './reading-proxy.service.js';
import { ReadingProxySettings } from './reading-proxy.settings.js';

@Module({
  controllers: [ReadingProxyController],
  providers: [ReadingProxySettings, ReadingProxyService],
})
export class ReadingProxyModule {}
