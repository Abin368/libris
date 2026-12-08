import { Inject, Injectable } from '@nestjs/common';

import type { BookCoverUpdatedV1Payload } from '../events/recommendation-consumer-events.js';
import { CacheService } from '../recommendations/cache.service.js';

@Injectable()
export class RecommendationCacheInvalidationService {
  constructor(@Inject(CacheService) private readonly cache: CacheService) {}

  async handleBookCoverUpdated(
    payload: BookCoverUpdatedV1Payload,
  ): Promise<void> {
    await this.cache.invalidateCover(
      payload.bookId,
      payload.providerVolumeId,
    );
  }
}