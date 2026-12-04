'use client';

import { useEffect, useState } from 'react';

import { RatingSummary } from '@/components/reviews/rating-summary';
import { ReviewForm } from '@/components/reviews/review-form';
import { ReviewList } from '@/components/reviews/review-list';
import {
  useBookReviews,
  useCreateReview,
  useDeleteReview,
  useMyReview,
  useUpdateReview,
} from '@/hooks/use-reviews';
import { ApiError } from '@/lib/api-client';
import type { BookReview } from '@/lib/reviews';
import { useAuthStore } from '@/stores/auth-store';

const PAGE_SIZE = 10;

type BookReviewsSectionProps = {
  catalogBookId: string | undefined;
  resolvingCatalog?: boolean;
  catalogError?: string | null;
  onRetryCatalog?: () => void;
};

export function BookReviewsSection({
  catalogBookId,
  resolvingCatalog = false,
  catalogError = null,
  onRetryCatalog,
}: BookReviewsSectionProps) {
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<BookReview[]>([]);
  const accessToken = useAuthStore((state) => state.accessToken);
  const currentUserId = useAuthStore((state) => state.userId);

  const listQuery = useBookReviews(catalogBookId, {
    limit: PAGE_SIZE,
    offset,
  });
  const mineQuery = useMyReview(catalogBookId);
  const createReview = useCreateReview(catalogBookId);
  const updateReview = useUpdateReview(catalogBookId);
  const deleteReview = useDeleteReview(catalogBookId);

  useEffect(() => {
    setOffset(0);
    setItems([]);
  }, [catalogBookId]);

  useEffect(() => {
    if (!listQuery.data) {
      return;
    }
    setItems((current) =>
      offset === 0
        ? listQuery.data.items
        : [...current, ...listQuery.data.items],
    );
  }, [listQuery.data, offset]);

  const pending =
    createReview.isPending ||
    updateReview.isPending ||
    deleteReview.isPending;

  if (!accessToken) {
    return (
      <section className="space-y-2 border-t border-border pt-8">
        <p className="font-display text-2xl text-ink">Ratings & reviews</p>
        <p className="state-muted">Sign in to rate and read reviews.</p>
      </section>
    );
  }

  if (resolvingCatalog) {
    return (
      <section className="space-y-2 border-t border-border pt-8">
        <p className="font-display text-2xl text-ink">Ratings & reviews</p>
        <p className="state-muted">Preparing catalog book…</p>
      </section>
    );
  }

  if (catalogError) {
    return (
      <section className="space-y-2 border-t border-border pt-8">
        <p className="font-display text-2xl text-ink">Ratings & reviews</p>
        <p className="text-sm text-red-300">{catalogError}</p>
        {onRetryCatalog ? (
          <button
            type="button"
            className="text-sm text-accent underline"
            onClick={onRetryCatalog}
          >
            Retry
          </button>
        ) : null}
      </section>
    );
  }

  if (!catalogBookId) {
    return (
      <section className="space-y-2 border-t border-border pt-8">
        <p className="font-display text-2xl text-ink">Ratings & reviews</p>
        <p className="state-muted">
          Import this book into the Libris catalog to rate or review it. Saving
          to My Library is optional.
        </p>
      </section>
    );
  }

  const summary = listQuery.data
    ? {
        averageRating: listQuery.data.averageRating,
        ratingCount: listQuery.data.ratingCount,
        reviewCount: listQuery.data.reviewCount,
      }
    : null;

  return (
    <section className="space-y-6 border-t border-border pt-8">
      {listQuery.isLoading ? (
        <p className="state-muted">Loading ratings…</p>
      ) : null}

      {listQuery.isError ? (
        <div className="space-y-2">
          <p className="text-sm text-red-300">
            {listQuery.error instanceof ApiError
              ? listQuery.error.message
              : 'Could not load ratings'}
          </p>
          <button
            type="button"
            className="text-sm text-accent underline"
            onClick={() => void listQuery.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="grid w-full items-start gap-8 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div className="space-y-5">
          {summary ? <RatingSummary summary={summary} /> : null}

          {mineQuery.isLoading ? (
            <p className="state-muted">Loading your contribution…</p>
          ) : (
            <ReviewForm
              existing={mineQuery.data}
              pending={pending}
              onSubmit={async (input) => {
                try {
                  if (mineQuery.data) {
                    await updateReview.mutateAsync({
                      id: mineQuery.data.id,
                      input,
                    });
                  } else {
                    await createReview.mutateAsync({
                      bookId: catalogBookId,
                      ...input,
                    });
                  }
                  setOffset(0);
                  setItems([]);
                } catch (error) {
                  throw new Error(
                    error instanceof ApiError
                      ? error.message
                      : 'Could not save your rating',
                  );
                }
              }}
              onDelete={
                mineQuery.data
                  ? async () => {
                      await deleteReview.mutateAsync(mineQuery.data!.id);
                      setOffset(0);
                      setItems([]);
                    }
                  : undefined
              }
            />
          )}
        </div>

        <div className="min-w-0 rounded-2xl border border-border bg-surface/50 p-5 sm:p-6">
          <h3 className="font-display text-xl text-ink">Community reviews</h3>
          <p className="mt-1 mb-4 text-sm text-secondary">
            What other Libris readers are saying about this title.
          </p>
          {listQuery.data ? (
            <ReviewList
              items={items}
              currentUserId={currentUserId}
              total={listQuery.data.total}
              limit={PAGE_SIZE}
              offset={0}
              loadingMore={listQuery.isFetching}
              onLoadMore={() => setOffset((current) => current + PAGE_SIZE)}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
