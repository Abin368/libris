/**
 * Supported genre ids (same twelve as the Libris web client).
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

export function genresToDiscoveryQuery(genres: readonly string[]): string {
  const tokens = genres.map((id) => {
    const normalized = id.trim().toLowerCase();
    const match = SUPPORTED_GENRES.find((genre) => genre.id === normalized);
    return match?.discoveryToken ?? normalized;
  });
  return Array.from(new Set(tokens)).join(',');
}

export function normalizeCategoryToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '-');
}

export function categoryOverlapsGenres(
  categories: readonly string[],
  genres: readonly string[],
): boolean {
  if (categories.length === 0 || genres.length === 0) {
    return false;
  }
  const genreSet = new Set(genres.map((g) => g.toLowerCase()));
  for (const category of categories) {
    const token = normalizeCategoryToken(category);
    for (const genre of genreSet) {
      if (token.includes(genre) || genre.includes(token)) {
        return true;
      }
    }
  }
  return false;
}