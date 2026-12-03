import { Inject, Injectable, Logger } from '@nestjs/common';

import { BookCatalogClient } from '../book-catalog/book-catalog.client.js';
import { Prisma, type BookReview } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateReviewDto } from './dto/create-review.dto.js';
import type {
  ListBookReviewsQuery,
  MyReviewQuery,
} from './dto/review-params.dto.js';
import {
  type BookReviewsResponse,
  type RatingSummary,
  roundAverage,
  toReviewResponse,
} from './dto/review-response.dto.js';
import type { UpdateReviewDto } from './dto/update-review.dto.js';
import {
  rethrowAsBookCatalogHttpException,
  reviewConflict,
  reviewNotFound,
} from './reviews.errors.js';

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

/** Non-empty trimmed review text qualifies as a written review. */
export function isWrittenReview(reviewText: string | null): boolean {
  return typeof reviewText === 'string' && reviewText.trim().length > 0;
}

/** Rows that count as written reviews (API never persists whitespace-only). */
const writtenReviewWhere = (bookId: string): Prisma.BookReviewWhereInput => ({
  bookId,
  reviewText: { not: null },
});

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(BookCatalogClient)
    private readonly bookCatalog: BookCatalogClient,
  ) {}

  async create(
    userId: string,
    dto: CreateReviewDto,
    authorization: string,
  ): Promise<BookReview> {
    let catalogBook;
    try {
      catalogBook = await this.bookCatalog.getBookById(
        dto.bookId,
        authorization,
      );
    } catch (error) {
      rethrowAsBookCatalogHttpException(error);
    }

    try {
      return await this.prisma.bookReview.create({
        data: {
          userId,
          bookId: catalogBook.id,
          rating: dto.rating,
          reviewText: dto.reviewText,
        },
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw reviewConflict();
      }
      this.logger.error('Failed to create book review');
      throw error;
    }
  }

  async listForBook(
    bookId: string,
    query: ListBookReviewsQuery,
  ): Promise<BookReviewsResponse> {
    const [summary, total, rows] = await this.prisma.$transaction([
      this.prisma.bookReview.aggregate({
        where: { bookId },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      this.prisma.bookReview.count({
        where: writtenReviewWhere(bookId),
      }),
      this.prisma.bookReview.findMany({
        where: writtenReviewWhere(bookId),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
    ]);

    return {
      averageRating: roundAverage(summary._avg.rating),
      ratingCount: summary._count._all,
      reviewCount: total,
      items: rows
        .filter((row) => isWrittenReview(row.reviewText))
        .map(toReviewResponse),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async summaryForBook(bookId: string): Promise<RatingSummary> {
    const [summary, reviewCount] = await this.prisma.$transaction([
      this.prisma.bookReview.aggregate({
        where: { bookId },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      this.prisma.bookReview.count({
        where: writtenReviewWhere(bookId),
      }),
    ]);

    return {
      averageRating: roundAverage(summary._avg.rating),
      ratingCount: summary._count._all,
      reviewCount,
    };
  }

  async getMine(
    userId: string,
    query: MyReviewQuery,
  ): Promise<BookReview | null> {
    if (!query.bookId) {
      // Without a book filter the frontend still needs a single optional
      // contribution lookup; return the most recently updated contribution.
      return this.prisma.bookReview.findFirst({
        where: { userId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      });
    }

    return this.prisma.bookReview.findFirst({
      where: { userId, bookId: query.bookId },
    });
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateReviewDto,
  ): Promise<BookReview> {
    const existing = await this.prisma.bookReview.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw reviewNotFound();
    }

    const data: Prisma.BookReviewUpdateInput = {};
    if (dto.rating !== undefined) {
      data.rating = dto.rating;
    }
    if (dto.reviewText !== undefined) {
      data.reviewText = dto.reviewText;
    }

    return this.prisma.bookReview.update({
      where: { id: existing.id },
      data,
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    const result = await this.prisma.bookReview.deleteMany({
      where: { id, userId },
    });
    if (result.count === 0) {
      throw reviewNotFound();
    }
  }
}
