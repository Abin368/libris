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
      <section className="mt-10 space-y-2 border-t border-ink/10 pt-8">
        <p className="font-display text-xl text-ink">Ratings & reviews</p>
        <p className="text-sm text-ink/60">Sign in to rate and read reviews.</p>
      </section>
    );
  }

  if (resolvingCatalog) {
    return (
      <section className="mt-10 space-y-2 border-t border-ink/10 pt-8">
        <p className="font-display text-xl text-ink">Ratings & reviews</p>
        <p className="text-sm text-ink/60">Preparing catalog book…</p>
      </section>
    );
  }

  if (catalogError) {
    return (
      <section className="mt-10 space-y-2 border-t border-ink/10 pt-8">
        <p className="font-display text-xl text-ink">Ratings & reviews</p>
        <p className="text-sm text-red-700">{catalogError}</p>
        {onRetryCatalog ? (
          <button
            type="button"
            className="text-sm text-teal underline"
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
      <section className="mt-10 space-y-2 border-t border-ink/10 pt-8">
        <p className="font-display text-xl text-ink">Ratings & reviews</p>
        <p className="text-sm text-ink/60">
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
    <section className="mt-10 space-y-6 border-t border-ink/10 pt-8">
      {listQuery.isLoading ? (
        <p className="text-sm text-ink/60">Loading ratings…</p>
      ) : null}

      {listQuery.isError ? (
        <div className="space-y-2">
          <p className="text-sm text-red-700">
            {listQuery.error instanceof ApiError
              ? listQuery.error.message
              : 'Could not load ratings'}
          </p>
          <button
            type="button"
            className="text-sm text-teal underline"
            onClick={() => void listQuery.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {summary ? <RatingSummary summary={summary} /> : null}

      <div className="max-w-xl">
        {mineQuery.isLoading ? (
          <p className="text-sm text-ink/60">Loading your contribution…</p>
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
    </section>
  );
}
