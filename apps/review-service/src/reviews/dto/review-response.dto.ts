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
