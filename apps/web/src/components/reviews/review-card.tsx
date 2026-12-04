'use client';

import { StarRating } from '@/components/reviews/star-rating';
import {
  formatReviewDate,
  NEUTRAL_REVIEWER_LABEL,
  type BookReview,
} from '@/lib/reviews';

type ReviewCardProps = {
  review: BookReview;
  isOwn?: boolean;
};

export function ReviewCard({ review, isOwn = false }: ReviewCardProps) {
  return (
    <article
      className={`space-y-2 border-t border-border py-4 first:border-t-0 first:pt-0 ${
        isOwn ? 'rounded-lg bg-accent/10 px-3 py-3 first:pt-3' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StarRating value={review.rating} readOnly size="sm" />
          <p className="text-sm font-medium text-ink">
            {isOwn ? 'Your review' : NEUTRAL_REVIEWER_LABEL}
          </p>
        </div>
        <time
          className="text-xs text-muted"
          dateTime={review.createdAt}
        >
          {formatReviewDate(review.createdAt)}
        </time>
      </div>
      {review.reviewText ? (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-secondary">
          {review.reviewText}
        </p>
      ) : null}
    </article>
  );
}
