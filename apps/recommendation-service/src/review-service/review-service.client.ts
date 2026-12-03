import { Inject, Injectable, Logger } from '@nestjs/common';

import type { UserRating } from '../engine/types.js';
import {
  REVIEW_SERVICE_FETCH,
  type ReviewServiceFetch,
} from './review-service.fetch.js';
import { ReviewServiceSettings } from './review-service.settings.js';

export interface BookRatingSummary {
  bookId: string;
  ratingCount: number;
  averageRating: number;
}

const PAGE_LIMIT = 100;
const MAX_RATINGS = 500;

@Injectable()
export class ReviewServiceClient {
  private readonly logger = new Logger(ReviewServiceClient.name);

  constructor(
    @Inject(ReviewServiceSettings)
    private readonly settings: ReviewServiceSettings,
    @Inject(REVIEW_SERVICE_FETCH) private readonly fetchFn: ReviewServiceFetch,
  ) {}

  async listMyRatings(authorization: string): Promise<UserRating[]> {
    const items: UserRating[] = [];
    let offset = 0;

    while (items.length < MAX_RATINGS) {
      const page = await this.fetchRatingsPage(authorization, offset);
      if (page === null) {
        break;
      }
      items.push(...page);
      if (page.length < PAGE_LIMIT) {
        break;
      }
      offset += PAGE_LIMIT;
    }

    return items.slice(0, MAX_RATINGS);
  }

  async getBookSummary(
    bookId: string,
    authorization: string,
  ): Promise<BookRatingSummary | null> {
    const url = `${this.settings.baseUrl}/reviews/books/${encodeURIComponent(bookId)}/summary`;

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          authorization,
          accept: 'application/json',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(this.settings.timeoutMs),
      });
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      this.logger.warn(
        `GET /reviews/books/:id/summary ${isTimeout ? 'timed out' : 'failed'}`,
      );
      return null;
    }

    if (!response.ok) {
      this.logger.warn(
        `GET /reviews/books/:id/summary returned ${response.status}`,
      );
      return null;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return null;
    }

    return this.parseSummary(payload, bookId);
  }

  private async fetchRatingsPage(
    authorization: string,
    offset: number,
  ): Promise<UserRating[] | null> {
    const params = new URLSearchParams({
      limit: String(PAGE_LIMIT),
      offset: String(offset),
    });
    const url = `${this.settings.baseUrl}/reviews/me/ratings?${params.toString()}`;

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          authorization,
          accept: 'application/json',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(this.settings.timeoutMs),
      });
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      this.logger.warn(
        `GET /reviews/me/ratings ${isTimeout ? 'timed out' : 'failed'}`,
      );
      return null;
    }

    if (!response.ok) {
      this.logger.warn(`GET /reviews/me/ratings returned ${response.status}`);
      return null;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return null;
    }

    return this.parseRatingsList(payload);
  }

  private parseRatingsList(payload: unknown): UserRating[] {
    if (typeof payload !== 'object' || payload === null) {
      return [];
    }
    const itemsRaw =
      (payload as { items?: unknown }).items ?? (payload as { ratings?: unknown }).ratings;
    if (!Array.isArray(itemsRaw)) {
      return [];
    }

    const ratings: UserRating[] = [];
    for (const item of itemsRaw) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const record = item as Record<string, unknown>;
      if (typeof record.bookId !== 'string') {
        continue;
      }
      if (typeof record.rating !== 'number') {
        continue;
      }
      ratings.push({
        bookId: record.bookId,
        rating: record.rating,
        hasWrittenReview: record.hasWrittenReview === true,
      });
    }
    return ratings;
  }

  private parseSummary(
    payload: unknown,
    bookId: string,
  ): BookRatingSummary | null {
    if (typeof payload !== 'object' || payload === null) {
      return null;
    }
    const record = payload as Record<string, unknown>;
    const ratingCount = record.ratingCount;
    const averageRating = record.averageRating;
    if (typeof ratingCount !== 'number' || typeof averageRating !== 'number') {
      return null;
    }
    return { bookId, ratingCount, averageRating };
  }
}