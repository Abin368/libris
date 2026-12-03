import type { BookReview } from '../../generated/prisma/client.js';

export interface ReviewResponse {
  id: string;
  userId: string;
  bookId: string;
  rating: number;
  reviewText: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RatingSummary {
  averageRating: number | null;
  ratingCount: number;
  reviewCount: number;
}

export interface BookReviewsResponse extends RatingSummary {
  items: ReviewResponse[];
  total: number;
  limit: number;
  offset: number;
}

/**
 * Slim rating row for preference / recommendation signals. Omits review text
 * so clients do not pull written content they do not need.
 */
export interface MyRatingItem {
  id: string;
  bookId: string;
  rating: number;
  hasWrittenReview: boolean;
  updatedAt: string;
}

export interface MyRatingsResponse {
  items: MyRatingItem[];
  total: number;
  limit: number;
  offset: number;
}

export function toMyRatingItem(review: BookReview): MyRatingItem {
  const text = review.reviewText?.trim() ?? '';
  return {
    id: review.id,
    bookId: review.bookId,
    rating: review.rating,
    hasWrittenReview: text.length > 0,
    updatedAt: review.updatedAt.toISOString(),
  };
}

export function toReviewResponse(review: BookReview): ReviewResponse {
  return {
    id: review.id,
    userId: review.userId,
    bookId: review.bookId,
    rating: review.rating,
    reviewText: review.reviewText,
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
  };
}

/** Round to one decimal place for display. */
export function roundAverage(average: number | null): number | null {
  if (average === null || !Number.isFinite(average)) {
    return null;
  }
  return Math.round(average * 10) / 10;
}
