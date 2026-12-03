'use client';

import { ReviewCard } from '@/components/reviews/review-card';
import type { BookReview } from '@/lib/reviews';

type ReviewListProps = {
  items: BookReview[];
  currentUserId?: string | null;
  total: number;
  limit: number;
  offset: number;
  onLoadMore?: () => void;
  loadingMore?: boolean;
};

export function ReviewList({
  items,
  currentUserId,
  total,
  limit,
  offset,
  onLoadMore,
  loadingMore = false,
}: ReviewListProps) {
  if (items.length === 0) {
    return (
      <p className="text-sm text-ink/60">
        No written reviews yet. Ratings without text still count toward the
        average.
      </p>
    );
  }

  const hasMore = offset + items.length < total;

  return (
    <div>
      {items.map((review) => (
        <ReviewCard
          key={review.id}
          review={review}
          isOwn={Boolean(currentUserId && review.userId === currentUserId)}
        />
      ))}
      {hasMore && onLoadMore ? (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={loadingMore}
          className="mt-2 text-sm text-teal underline disabled:opacity-60"
        >
          {loadingMore ? 'Loading…' : `Show more (next ${limit})`}
        </button>
      ) : null}
    </div>
  );
}
