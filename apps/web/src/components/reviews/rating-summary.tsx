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
        <p className="font-display text-2xl text-ink">Ratings & reviews</p>
        <p className="text-sm text-secondary">
          No one has rated this book yet. Be the first.
        </p>
      </div>
    );
  }

  const average = summary.averageRating ?? 0;

  return (
    <div className="space-y-3">
      <p className="font-display text-2xl text-ink">Ratings & reviews</p>
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-surface/70 px-4 py-3">
        <p className="font-display text-4xl text-accent">
          {average.toFixed(1)}
        </p>
        <div className="space-y-1">
          <StarRating value={Math.round(average)} readOnly size="sm" />
          <p className="text-sm text-secondary">
            {summary.ratingCount} rating{summary.ratingCount === 1 ? '' : 's'}
            {' · '}
            {summary.reviewCount} written review
            {summary.reviewCount === 1 ? '' : 's'}
          </p>
        </div>
      </div>
    </div>
  );
}
