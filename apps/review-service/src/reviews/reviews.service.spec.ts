import {
  BadGatewayException,
  ConflictException,
  GatewayTimeoutException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BookCatalogError } from '../book-catalog/book-catalog.errors.js';
import { Prisma, type BookReview } from '../generated/prisma/client.js';
import { roundAverage } from './dto/review-response.dto.js';
import { isWrittenReview, ReviewsService } from './reviews.service.js';

const userId = 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa';
const otherUserId = 'bbbbbbbb-bbbb-7bbb-8bbb-bbbbbbbbbbbb';
const bookId = '11111111-1111-7111-8111-111111111111';
const reviewId = '22222222-2222-7222-8222-222222222222';

function review(overrides: Partial<BookReview> = {}): BookReview {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: reviewId,
    userId,
    bookId,
    rating: 5,
    reviewText: 'An excellent book.',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('isWrittenReview / roundAverage', () => {
  it('treats only non-whitespace text as a written review', () => {
    expect(isWrittenReview('Great')).toBe(true);
    expect(isWrittenReview(null)).toBe(false);
    expect(isWrittenReview('')).toBe(false);
    expect(isWrittenReview('   ')).toBe(false);
  });

  it('rounds averages to one decimal place', () => {
    expect(roundAverage(4.26)).toBe(4.3);
    expect(roundAverage(null)).toBeNull();
  });
});

describe('ReviewsService', () => {
  const prisma = {
    bookReview: {
      create: vi.fn(),
      aggregate: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  const bookCatalog = {
    getBookById: vi.fn(),
  };

  let service: ReviewsService;

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (ops: Array<Promise<unknown>>) => Promise.all(ops),
    );
    service = new ReviewsService(
      prisma as never,
      bookCatalog as never,
    );
  });

  it('creates a contribution after validating the catalog book', async () => {
    bookCatalog.getBookById.mockResolvedValue({ id: bookId });
    prisma.bookReview.create.mockResolvedValue(review({ reviewText: null }));

    const created = await service.create(
      userId,
      { bookId, rating: 4, reviewText: null },
      'Bearer token',
    );

    expect(created.rating).toBe(5);
    expect(bookCatalog.getBookById).toHaveBeenCalledWith(bookId, 'Bearer token');
    expect(prisma.bookReview.create).toHaveBeenCalledWith({
      data: {
        userId,
        bookId,
        rating: 4,
        reviewText: null,
      },
    });
  });

  it('maps catalog 404/timeout/5xx to HTTP exceptions', async () => {
    bookCatalog.getBookById.mockRejectedValue(
      new BookCatalogError('NOT_FOUND'),
    );
    await expect(
      service.create(
        userId,
        { bookId, rating: 5, reviewText: null },
        'Bearer t',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    bookCatalog.getBookById.mockRejectedValue(new BookCatalogError('TIMEOUT'));
    await expect(
      service.create(
        userId,
        { bookId, rating: 5, reviewText: null },
        'Bearer t',
      ),
    ).rejects.toBeInstanceOf(GatewayTimeoutException);

    bookCatalog.getBookById.mockRejectedValue(
      new BookCatalogError('UPSTREAM_UNAVAILABLE'),
    );
    await expect(
      service.create(
        userId,
        { bookId, rating: 5, reviewText: null },
        'Bearer t',
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('maps unique constraint violations to 409', async () => {
    bookCatalog.getBookById.mockResolvedValue({ id: bookId });
    prisma.bookReview.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.create(
        userId,
        { bookId, rating: 5, reviewText: 'Hi' },
        'Bearer t',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('aggregates average/rating/review counts and paginates written reviews', async () => {
    const written = review();
    const ratingOnly = review({
      id: '33333333-3333-7333-8333-333333333333',
      reviewText: null,
      rating: 3,
    });
    prisma.bookReview.aggregate.mockResolvedValue({
      _avg: { rating: 4.0 },
      _count: { _all: 2 },
    });
    prisma.bookReview.count.mockResolvedValue(1);
    prisma.bookReview.findMany.mockResolvedValue([written, ratingOnly]);

    const result = await service.listForBook(bookId, { limit: 10, offset: 0 });

    expect(result.averageRating).toBe(4);
    expect(result.ratingCount).toBe(2);
    expect(result.reviewCount).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe(reviewId);
    expect(prisma.bookReview.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 10,
        skip: 0,
      }),
    );
  });

  it('updates rating only and review text only for the owner', async () => {
    prisma.bookReview.findFirst.mockResolvedValue(review());
    prisma.bookReview.update.mockResolvedValue(review({ rating: 3 }));

    await service.update(userId, reviewId, { rating: 3 });
    expect(prisma.bookReview.update).toHaveBeenCalledWith({
      where: { id: reviewId },
      data: { rating: 3 },
    });

    prisma.bookReview.update.mockResolvedValue(
      review({ reviewText: 'Updated' }),
    );
    await service.update(userId, reviewId, { reviewText: 'Updated' });
    expect(prisma.bookReview.update).toHaveBeenCalledWith({
      where: { id: reviewId },
      data: { reviewText: 'Updated' },
    });
  });

  it('returns 404 for cross-user update and delete', async () => {
    prisma.bookReview.findFirst.mockResolvedValue(null);
    await expect(
      service.update(otherUserId, reviewId, { rating: 1 }),
    ).rejects.toBeInstanceOf(NotFoundException);

    prisma.bookReview.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.remove(otherUserId, reviewId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('deletes the owner contribution', async () => {
    prisma.bookReview.deleteMany.mockResolvedValue({ count: 1 });
    await expect(service.remove(userId, reviewId)).resolves.toBeUndefined();
    expect(prisma.bookReview.deleteMany).toHaveBeenCalledWith({
      where: { id: reviewId, userId },
    });
  });

  it('scopes getMine to the authenticated user and optional book', async () => {
    prisma.bookReview.findFirst.mockResolvedValue(review());
    await service.getMine(userId, { bookId });
    expect(prisma.bookReview.findFirst).toHaveBeenCalledWith({
      where: { userId, bookId },
    });
  });
});
