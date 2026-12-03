import { Module } from '@nestjs/common';

import { ReviewServiceClient } from './review-service.client.js';
import { REVIEW_SERVICE_FETCH } from './review-service.fetch.js';
import { ReviewServiceSettings } from './review-service.settings.js';

@Module({
  providers: [
    ReviewServiceSettings,
    ReviewServiceClient,
    { provide: REVIEW_SERVICE_FETCH, useValue: fetch },
  ],
  exports: [ReviewServiceClient],
})
export class ReviewServiceModule {}