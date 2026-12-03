'use client';

import { useEffect, useState } from 'react';

import { StarRating } from '@/components/reviews/star-rating';
import {
  MAX_REVIEW_TEXT_LENGTH,
  validateReviewDraft,
  type BookReview,
} from '@/lib/reviews';

type ReviewFormProps = {
  existing?: BookReview | null;
  pending?: boolean;
  onSubmit: (input: {
    rating: number;
    reviewText: string | null;
  }) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
};

export function ReviewForm({
  existing,
  pending = false,
  onSubmit,
  onDelete,
}: ReviewFormProps) {
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [reviewText, setReviewText] = useState(existing?.reviewText ?? '');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    setRating(existing?.rating ?? 0);
    setReviewText(existing?.reviewText ?? '');
  }, [existing?.id, existing?.rating, existing?.reviewText]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const validated = validateReviewDraft({ rating, reviewText });
    if ('error' in validated) {
      setError(validated.error);
      return;
    }

    try {
      await onSubmit(validated);
      setSuccess(existing ? 'Your contribution was updated' : 'Thanks for rating this book');
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Could not save your rating',
      );
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
      <div className="space-y-1">
        <p className="text-sm font-medium text-ink">
          {existing ? 'Your rating' : 'Rate this book'}
        </p>
        <StarRating
          value={rating}
          onChange={setRating}
          label="Your rating"
          id="review-form-rating"
        />
      </div>

      <label className="block space-y-1 text-sm text-ink/80">
        <span className="font-medium text-ink">Written review (optional)</span>
        <textarea
          value={reviewText}
          onChange={(event) => setReviewText(event.target.value)}
          maxLength={MAX_REVIEW_TEXT_LENGTH}
          rows={4}
          disabled={pending}
          placeholder="Share what stood out — or leave blank for a rating only."
          className="w-full rounded-md border border-ink/15 bg-elevated px-3 py-2 text-sm text-ink outline-none focus:border-accent"
        />
        <span className="block text-xs text-ink/50">
          {reviewText.trim().length}/{MAX_REVIEW_TEXT_LENGTH}
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || rating < 1}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-canvas hover:bg-accent-hover disabled:opacity-60"
        >
          {pending
            ? 'Saving…'
            : existing
              ? 'Update contribution'
              : 'Submit rating'}
        </button>
        {existing && onDelete ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setError(null);
              setSuccess(null);
              void Promise.resolve(onDelete()).catch((deleteError: unknown) => {
                setError(
                  deleteError instanceof Error
                    ? deleteError.message
                    : 'Could not delete your contribution',
                );
              });
            }}
            className="rounded-md border border-ink/15 px-4 py-2 text-sm text-ink/70 disabled:opacity-60"
          >
            Delete
          </button>
        ) : null}
      </div>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {success ? <p className="text-sm text-teal-deep">{success}</p> : null}
    </form>
  );
}
