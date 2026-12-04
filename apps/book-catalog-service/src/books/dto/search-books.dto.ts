import { z } from 'zod';

export const SEARCH_MAX_RESULTS_DEFAULT = 20;
export const SEARCH_MAX_RESULTS_CAP = 40;
export const SEARCH_QUERY_MAX_LENGTH = 200;
export const SEARCH_LANGUAGE_MAX_LENGTH = 16;

/**
 * Query string for `GET /books/search`.
 *
 * Path/query values arrive as strings; coercion and defaults are applied here
 * so the handler always receives a normalized object.
 */
export const searchBooksQuerySchema = z.strictObject({
  q: z
    .string()
    .trim()
    .min(1)
    .max(SEARCH_QUERY_MAX_LENGTH),
  maxResults: z.coerce
    .number()
    .int()
    .min(1)
    .max(SEARCH_MAX_RESULTS_CAP)
    .default(SEARCH_MAX_RESULTS_DEFAULT),
  startIndex: z.coerce.number().int().min(0).default(0),
  language: z
    .string()
    .trim()
    .min(1)
    .max(SEARCH_LANGUAGE_MAX_LENGTH)
    .optional(),
  /**
   * Google Books volumes.list `orderBy`. `newest` uses provider publication
   * ordering; `relevance` is the provider default. Omitted → provider default.
   */
  orderBy: z.enum(['relevance', 'newest']).optional(),
});

export type SearchBooksQuery = z.infer<typeof searchBooksQuerySchema>;
