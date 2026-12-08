import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BOOK_COVER_UPDATED_ROUTING_KEY } from '../events/recommendation-consumer-events.js';
import { RecommendationCacheInvalidationService } from './recommendation-cache-invalidation.service.js';

describe('RecommendationCacheInvalidationService', () => {
  const cache = {
    invalidateCover: vi.fn(),
  };

  let service: RecommendationCacheInvalidationService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new RecommendationCacheInvalidationService(cache as never);
  });

  it('invalidates caches for the updated book', async () => {
    await service.handleBookCoverUpdated({
      eventId: '0192f5a0-0000-7000-8000-000000000099',
      eventType: BOOK_COVER_UPDATED_ROUTING_KEY,
      eventVersion: 1,
      occurredAt: '2026-03-26T12:00:00.000Z',
      producer: 'book-catalog-service',
      aggregateType: 'Book',
      aggregateId: '0192f5a0-0000-7000-8000-000000000001',
      bookId: '0192f5a0-0000-7000-8000-000000000001',
      providerVolumeId: 'google-volume-1',
      coverImageUrl: 'https://cdn.example.com/cover.jpg',
      coverOverrideUrl: 'https://cdn.example.com/override.jpg',
    });

    expect(cache.invalidateCover).toHaveBeenCalledWith(
      '0192f5a0-0000-7000-8000-000000000001',
      'google-volume-1',
    );
  });
});