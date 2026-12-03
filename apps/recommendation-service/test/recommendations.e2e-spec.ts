import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { BOOK_CATALOG_FETCH } from './../src/book-catalog/book-catalog.fetch.js';
import { AppModule } from './../src/app.module.js';
import { PrismaClient } from './../src/generated/prisma/client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { READING_SERVICE_FETCH } from './../src/reading-service/reading-service.fetch.js';
import { REVIEW_SERVICE_FETCH } from './../src/review-service/review-service.fetch.js';
import { USER_SERVICE_FETCH } from './../src/user-service/user-service.fetch.js';
import { e2eKeys } from './support/e2e-keys.js';
import { signTestToken, TEST_USER_ID } from './support/jwt-test-keys.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Recommendations (e2e)', () => {
  let app: NestFastifyApplication;
  let token: string;

  beforeAll(async () => {
    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes('/profiles/me')) {
        return jsonResponse({
          id: TEST_USER_ID,
          displayName: 'E2E Reader',
          preferredGenres: ['fantasy'],
        });
      }
      if (url.includes('/library')) {
        return jsonResponse({ items: [], total: 0, limit: 100, offset: 0 });
      }
      if (url.includes('/reviews/me/ratings')) {
        return jsonResponse({ items: [], total: 0, limit: 100, offset: 0 });
      }
      if (url.includes('/books/discovery')) {
        return jsonResponse({
          sections: [
            {
              id: 'fantasy-picks',
              title: 'Fantasy',
              status: 'ok',
              books: [
                {
                  providerVolumeId: 'vol-e2e-1',
                  title: 'Recommended Fantasy',
                  authors: ['Author'],
                  categories: ['Fantasy'],
                  language: 'en',
                  coverImageUrl: null,
                  description: null,
                  publisher: null,
                  publishedDate: null,
                  pageCount: null,
                  isbn10: null,
                  isbn13: null,
                },
              ],
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    const prismaMock = {
      recommendationCache: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      bookPopularitySnapshot: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      $connect: vi.fn(),
      $disconnect: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(USER_SERVICE_FETCH)
      .useValue(mockFetch)
      .overrideProvider(READING_SERVICE_FETCH)
      .useValue(mockFetch)
      .overrideProvider(REVIEW_SERVICE_FETCH)
      .useValue(mockFetch)
      .overrideProvider(BOOK_CATALOG_FETCH)
      .useValue(mockFetch)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    token = signTestToken(e2eKeys.privateKey);
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('GET /recommendations/for-me returns provider recommendations', async () => {
    const response = await request(app.getHttpServer())
      .get('/recommendations/for-me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.items.length).toBeGreaterThan(0);
    expect(response.body.items[0].providerVolumeId).toBe('vol-e2e-1');
    expect(response.body.cacheHit).toBe(false);
  });
});