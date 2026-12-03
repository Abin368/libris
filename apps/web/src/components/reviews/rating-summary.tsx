'use client';

import { StarRating } from '@/components/reviews/star-rating';
import type { RatingSummary as RatingSummaryData } from '@/lib/reviews';

type RatingSummaryProps = {
  summary: RatingSummaryData;
};

export function RatingSummary({ summary }: RatingSummaryProps) {
  if (summary.ratingCount === 0) {
    return (
      <div className="space-y-1">
        <p className="font-display text-xl text-ink">Ratings & reviews</p>
        <p className="text-sm text-ink/60">
          No one has rated this book yet. Be the first.
        </p>
      </div>
    );
  }

  const average = summary.averageRating ?? 0;

  return (
    <div className="space-y-2">
      <p className="font-display text-xl text-ink">Ratings & reviews</p>
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-display text-3xl text-ink">
          {average.toFixed(1)}
        </p>
        <StarRating value={Math.round(average)} readOnly size="sm" />
        <p className="text-sm text-ink/65">
          {summary.ratingCount} rating{summary.ratingCount === 1 ? '' : 's'}
          {' · '}
          {summary.reviewCount} written review
          {summary.reviewCount === 1 ? '' : 's'}
        </p>
      </div>
    </div>
  );
}
