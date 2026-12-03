import { BookCatalogClient } from '../book-catalog/book-catalog.client.js';
import { ReadingServiceClient } from '../reading-service/reading-service.client.js';
import { ReviewServiceClient } from '../review-service/review-service.client.js';
import { UserServiceClient } from '../user-service/user-service.client.js';
import { CacheService } from './cache.service.js';
import { RecommendationSettings } from './recommendation.settings.js';
import { RecommendationsService } from './recommendations.service.js';

describe('RecommendationsService', () => {
  const users = {
    getMeProfile: vi.fn(),
  };
  const reading = {
    listAllLibraryEntries: vi.fn(),
  };
  const reviews = {
    listMyRatings: vi.fn(),
  };
  const catalog = {
    getBooksByIds: vi.fn(),
    discovery: vi.fn(),
    getStoredBook: vi.fn(),
  };
  const cache = {
    read: vi.fn(),
    write: vi.fn(),
    invalidateUser: vi.fn(),
  };
  const settings = {
    cacheTtlMs: 60_000,
    defaultLimit: 12,
    maxLimit: 50,
  };

  let service: RecommendationsService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new RecommendationsService(
      users as unknown as UserServiceClient,
      reading as unknown as ReadingServiceClient,
      reviews as unknown as ReviewServiceClient,
      catalog as unknown as BookCatalogClient,
      cache as unknown as CacheService,
      settings as RecommendationSettings,
    );

    users.getMeProfile.mockResolvedValue({
      id: 'user-1',
      displayName: 'Reader',
      preferredGenres: ['fantasy'],
    });
    reading.listAllLibraryEntries.mockResolvedValue([]);
    reviews.listMyRatings.mockResolvedValue([]);
    catalog.getBooksByIds.mockResolvedValue(new Map());
    catalog.discovery.mockResolvedValue({
      sections: [
        {
          id: 'fantasy',
          title: 'Fantasy',
          status: 'ok',
          books: [
            {
              providerVolumeId: 'vol-1',
              title: 'Dragon Book',
              authors: ['Author'],
              categories: ['Fantasy'],
              language: 'en',
              coverImageUrl: null,
            },
          ],
        },
      ],
    });
    cache.read.mockResolvedValue(null);
    cache.write.mockResolvedValue(undefined);
  });

  it('returns ranked personalized items', async () => {
    const result = await service.forMe('user-1', 'Bearer token', 5, 0);
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items[0].provider).toBe('google-books');
    expect(result.items[0]?.section).toBe('personalized');
    expect(cache.write).toHaveBeenCalled();
  });

  it('serves cached lists when present', async () => {
    cache.read.mockResolvedValue({
      items: [
        {
          id: 'vol-cached',
          bookId: null,
          provider: 'google-books',
          providerVolumeId: 'vol-cached',
          title: 'Cached',
          authors: [],
          categories: [],
          coverImageUrl: null,
          language: null,
          score: 0.5,
          explanation: 'Cached item',
          reasons: ['popularity'],
          section: 'personalized',
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
      generatedAt: new Date().toISOString(),
      cacheHit: true,
      coldStart: false,
    });

    const result = await service.forMe('user-1', 'Bearer token');
    expect(result.cacheHit).toBe(true);
    expect(catalog.discovery).not.toHaveBeenCalled();
  });
});
