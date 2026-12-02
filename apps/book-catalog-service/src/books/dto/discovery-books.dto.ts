import { z } from 'zod';

export const DISCOVERY_GENRES_MAX_LENGTH = 200;

/**
 * Query string for `GET /books/discovery`.
 *
 * `genres` is an optional comma-separated list of interest tokens. Matching is
 * case-insensitive against curated section identifiers and aliases.
 */
export const discoveryBooksQuerySchema = z.strictObject({
  genres: z
    .string()
    .trim()
    .min(1)
    .max(DISCOVERY_GENRES_MAX_LENGTH)
    .optional(),
});

export type DiscoveryBooksQuery = z.infer<typeof discoveryBooksQuerySchema>;
