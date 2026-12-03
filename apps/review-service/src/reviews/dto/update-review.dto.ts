import { z } from 'zod';

import { MAX_REVIEW_TEXT_LENGTH, ratingSchema } from './create-review.dto.js';

/**
 * Partial update. Omitted `reviewText` leaves the existing value unchanged.
 * Explicit `null` clears written review text (rating-only). Whitespace-only
 * strings are rejected.
 */
export const updateReviewTextSchema = z
  .string()
  .max(MAX_REVIEW_TEXT_LENGTH)
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) {
      return undefined;
    }
    if (value === null) {
      return null;
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'reviewText cannot be only whitespace',
      });
      return z.NEVER;
    }
    return trimmed;
  });

export const updateReviewSchema = z
  .object({
    rating: ratingSchema.optional(),
    reviewText: updateReviewTextSchema,
  })
  .refine(
    (value) => value.rating !== undefined || value.reviewText !== undefined,
    { message: 'At least one of rating or reviewText is required' },
  );

export type UpdateReviewDto = z.infer<typeof updateReviewSchema>;
