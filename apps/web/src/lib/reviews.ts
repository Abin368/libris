export const MAX_REVIEW_TEXT_LENGTH = 5000;
export const NEUTRAL_REVIEWER_LABEL = 'Libris reader';

export interface BookReview {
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
  items: BookReview[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateReviewInput {
  bookId: string;
  rating: number;
  reviewText?: string | null;
}

export interface UpdateReviewInput {
  rating?: number;
  reviewText?: string | null;
}

export interface ListBookReviewsParams {
  limit?: number;
  offset?: number;
}

export function isWrittenReview(reviewText: string | null | undefined): boolean {
  return typeof reviewText === 'string' && reviewText.trim().length > 0;
}

export function validateReviewDraft(input: {
  rating: number;
  reviewText: string;
}): { rating: number; reviewText: string | null } | { error: string } {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    return { error: 'Choose a rating from 1 to 5 stars' };
  }

  const trimmed = input.reviewText.trim();
  if (input.reviewText.length > 0 && trimmed.length === 0) {
    return { error: 'Review text cannot be only whitespace' };
  }
  if (trimmed.length > MAX_REVIEW_TEXT_LENGTH) {
    return {
      error: `Review text must be at most ${MAX_REVIEW_TEXT_LENGTH} characters`,
    };
  }

  return {
    rating: input.rating,
    reviewText: trimmed.length === 0 ? null : trimmed,
  };
}

export function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
