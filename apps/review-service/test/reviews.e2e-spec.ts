import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { BookCatalogClient } from './../src/book-catalog/book-catalog.client.js';
import { BookCatalogError } from './../src/book-catalog/book-catalog.errors.js';
import {
  PrismaClient,
  type BookReview,
} from './../src/generated/prisma/client.js';
import { ReviewsService } from './../src/reviews/reviews.service.js';
import { e2eKeys } from './support/e2e-keys.js';
import { signTestToken, TEST_USER_ID } from './support/jwt-test-keys.js';

const bookId = '11111111-1111-7111-8111-111111111111';
const reviewId = '22222222-2222-7222-8222-222222222222';

function sampleReview(overrides: Partial<BookReview> = {}): BookReview {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: reviewId,
    userId: TEST_USER_ID,
    bookId,
    rating: 5,
    reviewText: 'An excellent book.',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Reviews API (e2e)', () => {
  let app: NestFastifyApplication;
  let reviews: {
    create: ReturnType<typeof vi.fn>;
    listForBook: ReturnType<typeof vi.fn>;
    summaryForBook: ReturnType<typeof vi.fn>;
    getMine: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
  let bookCatalog: {
    getBookById: ReturnType<typeof vi.fn>;
  };

  const authHeader = () => `Bearer ${signTestToken(e2eKeys.privateKey)}`;
  const otherAuthHeader = () =>
    `Bearer ${signTestToken(e2eKeys.privateKey, {
      subject: '0192f5a0-0000-7000-8000-000000000099',
    })}`;

  beforeAll(async () => {
    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);

    reviews = {
      create: vi.fn(),
      listForBook: vi.fn(),
      summaryForBook: vi.fn(),
      getMine: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    };
    bookCatalog = {
      getBookById: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ReviewsService)
      .useValue(reviews)
      .overrideProvider(BookCatalogClient)
      .useValue(bookCatalog)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);
  });

  const http = () => request(app.getHttpServer());

  it('rejects unauthenticated requests', async () => {
    await http().post('/reviews').send({ bookId, rating: 5 }).expect(401);
  });

  it('creates a rating plus review', async () => {
    reviews.create.mockResolvedValue(sampleReview());

    const response = await http()
      .post('/reviews')
      .set('Authorization', authHeader())
      .send({ bookId, rating: 5, reviewText: 'An excellent book.' })
      .expect(201);

    expect(response.body).toEqual(
      expect.objectContaining({
        id: reviewId,
        bookId,
        rating: 5,
        reviewText: 'An excellent book.',
        userId: TEST_USER_ID,
      }),
    );
    expect(reviews.create).toHaveBeenCalledWith(
      TEST_USER_ID,
      {
        bookId,
        rating: 5,
        reviewText: 'An excellent book.',
      },
      expect.stringMatching(/^Bearer /),
    );
  });

  it('creates a rating-only contribution', async () => {
    reviews.create.mockResolvedValue(sampleReview({ reviewText: null }));

    const response = await http()
      .post('/reviews')
      .set('Authorization', authHeader())
      .send({ bookId, rating: 4 })
      .expect(201);

    expect(response.body.reviewText).toBeNull();
    expect(reviews.create).toHaveBeenCalledWith(
      TEST_USER_ID,
      { bookId, rating: 4, reviewText: null },
      expect.stringMatching(/^Bearer /),
    );
  });

  it('rejects invalid ratings and whitespace-only reviews', async () => {
    await http()
      .post('/reviews')
      .set('Authorization', authHeader())
      .send({ bookId, rating: 9 })
      .expect(400);

    await http()
      .post('/reviews')
      .set('Authorization', authHeader())
      .send({ bookId, rating: 5, reviewText: '   ' })
      .expect(400);
  });

  it('lists book reviews with summary fields', async () => {
    reviews.listForBook.mockResolvedValue({
      averageRating: 4.5,
      ratingCount: 2,
      reviewCount: 1,
      items: [
        {
          id: reviewId,
          userId: TEST_USER_ID,
          bookId,
          rating: 5,
          reviewText: 'An excellent book.',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });

    const response = await http()
      .get(`/reviews/books/${bookId}`)
      .query({ limit: 20, offset: 0 })
      .set('Authorization', authHeader())
      .expect(200);

    expect(response.body.averageRating).toBe(4.5);
    expect(response.body.ratingCount).toBe(2);
    expect(response.body.reviewCount).toBe(1);
    expect(response.body.items).toHaveLength(1);
  });

  it('returns summary separately', async () => {
    reviews.summaryForBook.mockResolvedValue({
      averageRating: 5,
      ratingCount: 1,
      reviewCount: 0,
    });

    const response = await http()
      .get(`/reviews/books/${bookId}/summary`)
      .set('Authorization', authHeader())
      .expect(200);

    expect(response.body).toEqual({
      averageRating: 5,
      ratingCount: 1,
      reviewCount: 0,
    });
  });

  it('returns the caller contribution via /reviews/me', async () => {
    reviews.getMine.mockResolvedValue(sampleReview({ reviewText: null }));

    const response = await http()
      .get('/reviews/me')
      .query({ bookId })
      .set('Authorization', authHeader())
      .expect(200);

    expect(response.body.id).toBe(reviewId);
    expect(reviews.getMine).toHaveBeenCalledWith(TEST_USER_ID, { bookId });
  });

  it('updates and deletes own contribution', async () => {
    reviews.update.mockResolvedValue(
      sampleReview({ rating: 3, reviewText: 'Changed' }),
    );

    await http()
      .patch(`/reviews/${reviewId}`)
      .set('Authorization', authHeader())
      .send({ rating: 3, reviewText: 'Changed' })
      .expect(200);

    expect(reviews.update).toHaveBeenCalledWith(TEST_USER_ID, reviewId, {
      rating: 3,
      reviewText: 'Changed',
    });

    reviews.remove.mockResolvedValue(undefined);
    await http()
      .delete(`/reviews/${reviewId}`)
      .set('Authorization', authHeader())
      .expect(204);
    expect(reviews.remove).toHaveBeenCalledWith(TEST_USER_ID, reviewId);
  });

  it('uses JWT subject for ownership even when another user calls', async () => {
    reviews.update.mockResolvedValue(sampleReview());

    await http()
      .patch(`/reviews/${reviewId}`)
      .set('Authorization', otherAuthHeader())
      .send({ rating: 1 })
      .expect(200);

    expect(reviews.update).toHaveBeenCalledWith(
      '0192f5a0-0000-7000-8000-000000000099',
      reviewId,
      { rating: 1 },
    );
  });

  // Book catalog client is exercised via the real ReviewsService in unit tests;
  // keep this stub available so e2e can assert wiring if needed.
  it('keeps BookCatalogClient override injectable', () => {
    expect(bookCatalog.getBookById).toBeTypeOf('function');
    expect(BookCatalogError).toBeTypeOf('function');
  });
});
