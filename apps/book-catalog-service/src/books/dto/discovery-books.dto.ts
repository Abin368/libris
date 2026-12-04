import { z } from 'zod';

export const DISCOVERY_GENRES_MAX_LENGTH = 200;
export const DISCOVERY_SESSION_SEED_MAX_LENGTH = 64;
export const DISCOVERY_EXCLUDE_VOLUME_IDS_MAX_LENGTH = 1800;
export const DISCOVERY_EXCLUDE_VOLUME_IDS_MAX_COUNT = 48;

/**
 * Query string for `GET /books/discovery`.
 *
 * `genres` is an optional comma-separated list of interest tokens. Matching is
 * case-insensitive against curated section identifiers and aliases.
 *
 * `sessionSeed` + `rotation` rotate shelf selections deterministically without
 * re-querying Google when candidate pages are still cached.
 * `excludeVolumeIds` is an optional comma-separated list of recently shown
 * provider volume ids to prefer avoiding.
 */
export const discoveryBooksQuerySchema = z.strictObject({
  genres: z
    .string()
    .trim()
    .min(1)
    .max(DISCOVERY_GENRES_MAX_LENGTH)
    .optional(),
  sessionSeed: z
    .string()
    .trim()
    .min(1)
    .max(DISCOVERY_SESSION_SEED_MAX_LENGTH)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  rotation: z.coerce.number().int().min(0).max(10_000).optional(),
  excludeVolumeIds: z
    .string()
    .trim()
    .min(1)
    .max(DISCOVERY_EXCLUDE_VOLUME_IDS_MAX_LENGTH)
    .optional(),
});

export type DiscoveryBooksQuery = z.infer<typeof discoveryBooksQuerySchema>;

/**
 * Parses comma-separated Google volume ids, preserving first-seen order and
 * capping the list to keep query strings and exclusion sets bounded.
 */
export function parseExcludeVolumeIds(
  value: string | undefined,
): string[] {
  if (value === undefined) {
    return [];
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const part of value.split(',')) {
    const id = part.trim();
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    ids.push(id);
    if (ids.length >= DISCOVERY_EXCLUDE_VOLUME_IDS_MAX_COUNT) {
      break;
    }
  }
  return ids;
}
