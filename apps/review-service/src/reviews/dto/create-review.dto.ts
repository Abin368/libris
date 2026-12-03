import { z } from 'zod';

export const MAX_REVIEW_TEXT_LENGTH = 5000;

/**
 * Trims review text. Empty / whitespace-only becomes null (rating-only).
 * Rejects whitespace-only when the field was explicitly supplied as a string
 * that is not empty after considering the optional contract below.
 */
export const reviewTextSchema = z
  .string()
  .max(MAX_REVIEW_TEXT_LENGTH)
  .optional()
  .nullable()
  .transform((value, ctx) => {
    if (value === undefined || value === null) {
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

export const ratingSchema = z.number().int().min(1).max(5);

export const createReviewSchema = z.object({
  bookId: z.uuid(),
  rating: ratingSchema,
  reviewText: reviewTextSchema,
});

export type CreateReviewDto = z.infer<typeof createReviewSchema>;
