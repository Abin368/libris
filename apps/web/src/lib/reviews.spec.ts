import { describe, expect, it } from 'vitest';

import {
  isWrittenReview,
  MAX_REVIEW_TEXT_LENGTH,
  validateReviewDraft,
} from '@/lib/reviews';

describe('review helpers', () => {
  it('detects written reviews', () => {
    expect(isWrittenReview('Great')).toBe(true);
    expect(isWrittenReview(null)).toBe(false);
    expect(isWrittenReview('   ')).toBe(false);
  });

  it('validates rating-only and written drafts', () => {
    expect(validateReviewDraft({ rating: 5, reviewText: '' })).toEqual({
      rating: 5,
      reviewText: null,
    });
    expect(
      validateReviewDraft({ rating: 4, reviewText: '  Loved it.  ' }),
    ).toEqual({
      rating: 4,
      reviewText: 'Loved it.',
    });
  });

  it('rejects invalid ratings and whitespace-only text', () => {
    expect(validateReviewDraft({ rating: 0, reviewText: '' })).toEqual({
      error: 'Choose a rating from 1 to 5 stars',
    });
    expect(validateReviewDraft({ rating: 3, reviewText: '   ' })).toEqual({
      error: 'Review text cannot be only whitespace',
    });
    expect(
      validateReviewDraft({
        rating: 5,
        reviewText: 'a'.repeat(MAX_REVIEW_TEXT_LENGTH + 1),
      }),
    ).toEqual({
      error: `Review text must be at most ${MAX_REVIEW_TEXT_LENGTH} characters`,
    });
  });
});
