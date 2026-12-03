/**
 * Genre tokens for onboarding and discovery.
 *
 * Tokens with discovery aliases in book-catalog-service are passed through to
 * GET /api/books/discovery?genres=... and filter curated sections.
 *
 * Tokens without a matching backend section still validate on the client so
 * users can express interest; the discovery API ignores unknown tokens.
 *
 * Canonical ownership is User Service `preferredGenres` on the profile.
 * localStorage (`libris.genrePreferences.v1`) is a cache plus migration source
 * for existing browser-only preferences — see `genre-preferences-sync.ts`.
 */
export const SUPPORTED_GENRES = [
  { id: 'fantasy', label: 'Fantasy', discoveryToken: 'fantasy' },
  {
    id: 'science-fiction',
    label: 'Science Fiction',
    discoveryToken: 'science-fiction',
  },
  { id: 'mystery', label: 'Mystery', discoveryToken: 'mystery' },
  { id: 'thriller', label: 'Thriller', discoveryToken: 'thriller' },
  { id: 'romance', label: 'Romance', discoveryToken: 'romance' },
  { id: 'self-help', label: 'Self-help', discoveryToken: 'self-help' },
  { id: 'history', label: 'History', discoveryToken: 'history' },
  { id: 'technology', label: 'Technology', discoveryToken: 'technology' },
  { id: 'fiction', label: 'Fiction', discoveryToken: 'fiction' },
  { id: 'non-fiction', label: 'Non-fiction', discoveryToken: 'non-fiction' },
  { id: 'biography', label: 'Biography', discoveryToken: 'biography' },
  { id: 'horror', label: 'Horror', discoveryToken: 'horror' },
] as const;

export type GenreId = (typeof SUPPORTED_GENRES)[number]['id'];

const GENRE_IDS = new Set<string>(SUPPORTED_GENRES.map((genre) => genre.id));

export function isSupportedGenreId(value: string): value is GenreId {
  return GENRE_IDS.has(value);
}

export function normalizeGenreIds(values: readonly string[]): GenreId[] {
  const seen = new Set<GenreId>();
  const result: GenreId[] = [];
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

export function genresToDiscoveryQuery(genres: readonly GenreId[]): string {
  const tokens = genres.map((id) => {
    const match = SUPPORTED_GENRES.find((genre) => genre.id === id);
    return match?.discoveryToken ?? id;
  });
  return Array.from(new Set(tokens)).join(',');
}
