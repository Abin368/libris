import { describe, expect, it } from 'vitest';

import { createReviewSchema } from './create-review.dto.js';
import { updateReviewSchema } from './update-review.dto.js';

const bookId = '11111111-1111-7111-8111-111111111111';

describe('createReviewSchema', () => {
  it('accepts rating-only contributions', () => {
    const parsed = createReviewSchema.parse({ bookId, rating: 5 });
    expect(parsed).toEqual({ bookId, rating: 5, reviewText: null });
  });

  it('trims review text', () => {
    const parsed = createReviewSchema.parse({
      bookId,
      rating: 4,
      reviewText: '  Excellent read.  ',
    });
    expect(parsed.reviewText).toBe('Excellent read.');
  });

  it('rejects whitespace-only review text', () => {
    expect(() =>
      createReviewSchema.parse({ bookId, rating: 3, reviewText: '   ' }),
    ).toThrow();
  });

  it('rejects ratings outside 1–5 and non-integers', () => {
    expect(() =>
      createReviewSchema.parse({ bookId, rating: 0 }),
    ).toThrow();
    expect(() =>
      createReviewSchema.parse({ bookId, rating: 6 }),
    ).toThrow();
    expect(() =>
      createReviewSchema.parse({ bookId, rating: 3.5 }),
    ).toThrow();
  });

  it('rejects reviews longer than 5000 characters', () => {
    expect(() =>
      createReviewSchema.parse({
        bookId,
        rating: 5,
        reviewText: 'a'.repeat(5001),
      }),
    ).toThrow();
  });

  it('rejects invalid bookId', () => {
    expect(() =>
      createReviewSchema.parse({ bookId: 'not-a-uuid', rating: 5 }),
    ).toThrow();
  });
});

describe('updateReviewSchema', () => {
  it('allows rating-only and review-only updates', () => {
    expect(updateReviewSchema.parse({ rating: 2 })).toEqual({ rating: 2 });
    expect(updateReviewSchema.parse({ reviewText: ' Updated ' })).toEqual({
      reviewText: 'Updated',
    });
  });

  it('allows clearing review text with null', () => {
    expect(updateReviewSchema.parse({ reviewText: null })).toEqual({
      reviewText: null,
    });
  });

  it('rejects empty patches and whitespace-only text', () => {
    expect(() => updateReviewSchema.parse({})).toThrow();
    expect(() => updateReviewSchema.parse({ reviewText: '  ' })).toThrow();
  });
});
