import { z } from 'zod';

import { isSupportedGenreId } from '../../engine/genres.js';

export const recommendationQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  genre: z
    .string()
    .trim()
    .optional()
    .refine((value) => value === undefined || isSupportedGenreId(value), {
      message: 'Unsupported genre id',
    }),
});

export const similarQuerySchema = recommendationQuerySchema.extend({
  excludeLibrary: z
    .union([z.literal('true'), z.literal('false')])
    .optional()
    .transform((value) => value === 'true'),
});

export type RecommendationQuery = z.infer<typeof recommendationQuerySchema>;
export type SimilarQuery = z.infer<typeof similarQuerySchema>;