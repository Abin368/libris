import { Inject, Injectable, Logger } from '@nestjs/common';

import { BookCatalogClient } from '../book-catalog/book-catalog.client.js';
import { Prisma, type BookReview } from '../generated/prisma/client.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateReviewDto } from './dto/create-review.dto.js';
import type {
  ListBookReviewsQuery,
  ListMyRatingsQuery,
  MyReviewQuery,
} from './dto/review-params.dto.js';
import {
  type BookReviewsResponse,
  type RatingSummary,
  roundAverage,
  toReviewResponse,
} from './dto/review-response.dto.js';
import type { UpdateReviewDto } from './dto/update-review.dto.js';
import { toReviewPublishedOutboxEvent } from './events/review-published.event.js';
import { toReviewUnpublishedOutboxEvent } from './events/review-unpublished.event.js';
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

function reviewEventBase(review: Pick<BookReview, 'id' | 'userId' | 'bookId' | 'rating'>) {
  return {
    userId: review.userId,
    bookId: review.bookId,
    reviewId: review.id,
    rating: review.rating,
  };
}

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(BookCatalogClient)
    private readonly bookCatalog: BookCatalogClient,
    @Inject(OutboxWriterService)
    private readonly outbox: OutboxWriterService,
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
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.bookReview.create({
          data: {
            userId,
            bookId: catalogBook.id,
            rating: dto.rating,
            reviewText: dto.reviewText,
          },
        });

        if (isWrittenReview(created.reviewText)) {
          await this.outbox.enqueue(
            tx,
            toReviewPublishedOutboxEvent(reviewEventBase(created)),
          );
        }

        return created;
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

  /**
   * Paginated ratings for one user (JWT subject). Includes rating-only rows.
   * Ordered newest `updatedAt` first for stable preference sampling.
   */
  async listMine(
    userId: string,
    query: ListMyRatingsQuery,
  ): Promise<{
    items: BookReview[];
    total: number;
    limit: number;
    offset: number;
  }> {
    const where = { userId };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.bookReview.count({ where }),
      this.prisma.bookReview.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
    ]);

    return {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
    };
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

    const ratingChanged =
      dto.rating !== undefined && dto.rating !== existing.rating;
    const textChanged =
      dto.reviewText !== undefined && dto.reviewText !== existing.reviewText;

    if (!ratingChanged && !textChanged) {
      return existing;
    }

    const data: Prisma.BookReviewUpdateInput = {};
    if (dto.rating !== undefined) {
      data.rating = dto.rating;
    }
    if (dto.reviewText !== undefined) {
      data.reviewText = dto.reviewText;
    }

    const wasWritten = isWrittenReview(existing.reviewText);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.bookReview.update({
        where: { id: existing.id },
        data,
      });

      const nowWritten = isWrittenReview(updated.reviewText);

      if (wasWritten && !nowWritten) {
        await this.outbox.enqueue(
          tx,
          toReviewUnpublishedOutboxEvent(reviewEventBase(updated)),
        );
      } else if (
        nowWritten &&
        (!wasWritten || ratingChanged || textChanged)
      ) {
        await this.outbox.enqueue(
          tx,
          toReviewPublishedOutboxEvent(reviewEventBase(updated)),
        );
      }

      return updated;
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.bookReview.findFirst({
        where: { id, userId },
      });
      if (!existing) {
        throw reviewNotFound();
      }

      await tx.bookReview.delete({ where: { id: existing.id } });

      if (isWrittenReview(existing.reviewText)) {
        await this.outbox.enqueue(
          tx,
          toReviewUnpublishedOutboxEvent(reviewEventBase(existing)),
        );
      }
    });
  }
}