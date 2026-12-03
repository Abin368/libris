import { Module } from '@nestjs/common';

import { ReadingServiceClient } from './reading-service.client.js';
import { READING_SERVICE_FETCH } from './reading-service.fetch.js';
import { ReadingServiceSettings } from './reading-service.settings.js';

@Module({
  providers: [
    ReadingServiceSettings,
    ReadingServiceClient,
    { provide: READING_SERVICE_FETCH, useValue: fetch },
  ],
  exports: [ReadingServiceClient],
})
export class ReadingServiceModule {}