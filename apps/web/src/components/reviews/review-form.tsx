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

  const isEditing = Boolean(existing);
  const remaining = MAX_REVIEW_TEXT_LENGTH - reviewText.trim().length;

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
      setSuccess(
        existing
          ? 'Your contribution was updated'
          : 'Thanks for rating this book',
      );
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Could not save your rating',
      );
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-5 rounded-2xl border border-border bg-elevated/80 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-xl text-ink">
            {isEditing ? 'Edit your review' : 'Write a review'}
          </p>
          <p className="mt-1 text-sm text-secondary">
            {isEditing
              ? 'Update your rating or notes anytime — changes save to this book.'
              : 'Rate the book, and add a short note if you like.'}
          </p>
        </div>
        {isEditing ? (
          <span className="rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
            Editing
          </span>
        ) : null}
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-surface/60 px-4 py-3">
        <p className="text-sm font-medium text-ink">
          {isEditing ? 'Your rating' : 'Rate this book'}
        </p>
        <StarRating
          value={rating}
          onChange={setRating}
          label="Your rating"
          id="review-form-rating"
        />
      </div>

      <label className="block space-y-2 text-sm text-secondary">
        <span className="font-medium text-ink">Written review (optional)</span>
        <textarea
          value={reviewText}
          onChange={(event) => setReviewText(event.target.value)}
          maxLength={MAX_REVIEW_TEXT_LENGTH}
          rows={6}
          disabled={pending}
          placeholder="Share what stood out — or leave blank for a rating only."
          className="input-field min-h-[9rem] resize-y leading-relaxed"
        />
        <span className="flex justify-between gap-3 text-xs text-muted">
          <span>
            {reviewText.trim().length}/{MAX_REVIEW_TEXT_LENGTH}
          </span>
          <span>{remaining} characters left</span>
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <button
          type="submit"
          disabled={pending || rating < 1}
          className="btn-primary"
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
            className="btn-ghost"
          >
            Delete
          </button>
        ) : null}
      </div>

      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      {success ? <p className="text-sm text-accent">{success}</p> : null}
    </form>
  );
}
