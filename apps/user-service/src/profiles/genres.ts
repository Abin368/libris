/**
 * Canonical genre preference IDs shared with the web client
 * (`apps/web/src/lib/genres.ts`) and recommendation-service.
 */
export const SUPPORTED_GENRE_IDS = [
  'fantasy',
  'science-fiction',
  'mystery',
  'thriller',
  'romance',
  'self-help',
  'history',
  'technology',
  'fiction',
  'non-fiction',
  'biography',
  'horror',
] as const;

export type SupportedGenreId = (typeof SUPPORTED_GENRE_IDS)[number];

const GENRE_ID_SET = new Set<string>(SUPPORTED_GENRE_IDS);

export const PREFERRED_GENRES_MAX = SUPPORTED_GENRE_IDS.length;

export function isSupportedGenreId(value: string): value is SupportedGenreId {
  return GENRE_ID_SET.has(value);
}

/** Deduplicate, lowercase-trim, drop unknown tokens; preserve first-seen order. */
export function normalizePreferredGenres(
  values: readonly string[],
): SupportedGenreId[] {
  const seen = new Set<SupportedGenreId>();
  const result: SupportedGenreId[] = [];
  for (const value of values) {
    const id = value.trim().toLowerCase();
    if (!isSupportedGenreId(id) || seen.has(id)) {
      continue;
    }
    seen.add(id);
    result.push(id);
  }
  return result;
}

export function preferredGenresEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((genre, index) => genre === right[index]);
}
