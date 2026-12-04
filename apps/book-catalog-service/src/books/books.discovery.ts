import { DISCOVERY_QUALITY_FETCH_LIMIT } from './books.discovery-quality.js';

/**
 * Curated discovery categories for the Libris homepage. These are Google Books
 * subject queries plus transparent post-filters — not Libris activity rankings
 * or a definitive global popularity chart.
 */
export type DiscoveryOrderBy = 'relevance' | 'newest';
export type DiscoveryRanking = 'provider' | 'newest' | 'popularity';

export interface DiscoverySectionDefinition {
  id: string;
  title: string;
  /** Tokens that select this section when `genres` is supplied. */
  aliases: readonly string[];
  /** Google Books `q` value for this curated category. */
  query: string;
  /** Google Books `orderBy` for this shelf. */
  orderBy?: DiscoveryOrderBy;
  /** How results are ranked after the provider responds. */
  ranking?: DiscoveryRanking;
  /** Provider page size before quality filtering (capped at 40). */
  fetchLimit?: number;
  /**
   * Featured shelves (Latest / Popular) always appear at the top, even when
   * the user has genre preferences.
   */
  featured?: boolean;
}

export const DISCOVERY_SECTION_LIMIT = 8;
export const DISCOVERY_FETCH_CONCURRENCY = 3;

/**
 * Featured discovery shelves shown above genre browsing. Latest Releases uses
 * Google `orderBy=newest`. Popular Books ranks by Google ratings signals
 * (ratingsCount × averageRating) — not a global bestseller list.
 */
export const FEATURED_DISCOVERY_SECTIONS: readonly DiscoverySectionDefinition[] =
  [
    {
      id: 'latest-releases',
      title: 'Latest Releases',
      aliases: [
        'latest-releases',
        'latest',
        'newest',
        'new-releases',
        'new releases',
      ],
      // Trade keyword + newest ordering. Google Books is not a complete global
      // new-release feed — quality ranking drops academic/catalogue noise and
      // prefers recent reader-facing titles when the provider supplies dates.
      query: 'fiction',
      orderBy: 'newest',
      ranking: 'newest',
      fetchLimit: DISCOVERY_QUALITY_FETCH_LIMIT,
      featured: true,
    },
    {
      id: 'popular-books',
      title: 'Popular Books',
      aliases: ['popular-books', 'popular', 'bestsellers'],
      // subject:fiction + relevance tends to surface recognisable trade titles;
      // we then re-rank by Google rating signals when present.
      query: 'subject:fiction',
      orderBy: 'relevance',
      ranking: 'popularity',
      fetchLimit: DISCOVERY_QUALITY_FETCH_LIMIT,
      featured: true,
    },
  ] as const;

/**
 * Interest / genre shelves. Sorted like Latest Releases (`orderBy=newest`).
 * Use trade keywords (not `subject:`) — Google's newest subject results are
 * often sparse academic records that leave shelves empty after quality filters.
 */
export const GENRE_DISCOVERY_SECTIONS: readonly DiscoverySectionDefinition[] = [
  {
    id: 'popular-fiction',
    title: 'New Fiction',
    aliases: ['popular-fiction', 'fiction', 'popular fiction', 'new fiction'],
    query: 'fiction',
    orderBy: 'newest',
    ranking: 'newest',
    fetchLimit: DISCOVERY_QUALITY_FETCH_LIMIT,
  },
  {
    id: 'fantasy',
    title: 'Fantasy',
    aliases: ['fantasy'],
    query: 'fantasy',
    orderBy: 'newest',
    ranking: 'newest',
    fetchLimit: DISCOVERY_QUALITY_FETCH_LIMIT,
  },
  {
    id: 'science-fiction',
    title: 'Science Fiction',
    aliases: ['science-fiction', 'sci-fi', 'scifi', 'science fiction'],
    query: 'science fiction',
    orderBy: 'newest',
    ranking: 'newest',
    fetchLimit: DISCOVERY_QUALITY_FETCH_LIMIT,
  },
  {
    id: 'mystery-thriller',
    title: 'Mystery and Thriller',
    aliases: [
      'mystery-thriller',
      'mystery',
      'thriller',
      'mystery and thriller',
    ],
    query: 'mystery',
    orderBy: 'newest',
    ranking: 'newest',
    fetchLimit: DISCOVERY_QUALITY_FETCH_LIMIT,
  },
  {
    id: 'romance',
    title: 'Romance',
    aliases: ['romance'],
    query: 'romance',
    orderBy: 'newest',
    ranking: 'newest',
    fetchLimit: DISCOVERY_QUALITY_FETCH_LIMIT,
  },
  {
    id: 'self-help',
    title: 'Self-help',
    aliases: ['self-help', 'self help', 'selfhelp'],
    query: 'self help',
    orderBy: 'newest',
    ranking: 'newest',
    fetchLimit: DISCOVERY_QUALITY_FETCH_LIMIT,
  },
  {
    id: 'technology',
    title: 'Technology',
    aliases: ['technology', 'tech'],
    query: 'technology',
    orderBy: 'newest',
    ranking: 'newest',
    fetchLimit: DISCOVERY_QUALITY_FETCH_LIMIT,
  },
] as const;

/** Featured shelves followed by genre shelves (homepage default order). */
export const DEFAULT_DISCOVERY_SECTIONS: readonly DiscoverySectionDefinition[] =
  [...FEATURED_DISCOVERY_SECTIONS, ...GENRE_DISCOVERY_SECTIONS];

function normalizeGenreToken(value: string): string {
  return value.trim().toLowerCase().replace(/_/g, '-').replace(/\s+/g, ' ');
}

/**
 * Parses a comma-separated genres string into normalized interest tokens.
 */
export function parseGenreTokens(genres: string | undefined): string[] {
  if (genres === undefined) {
    return [];
  }
  const tokens: string[] = [];
  const seen = new Set<string>();
  for (const part of genres.split(',')) {
    const token = normalizeGenreToken(part);
    if (!token || seen.has(token)) {
      continue;
    }
    seen.add(token);
    tokens.push(token);
  }
  return tokens;
}

/**
 * Resolves which curated sections to return.
 * Featured shelves (Latest Releases, Popular Books) are always included first.
 * With no genres, all genre shelves follow. With genres, only matching genre
 * sections are included (preserving default order). Unknown tokens are ignored.
 */
export function resolveDiscoverySections(
  genres: string | undefined,
): DiscoverySectionDefinition[] {
  const featured = [...FEATURED_DISCOVERY_SECTIONS];
  const tokens = parseGenreTokens(genres);
  if (tokens.length === 0) {
    return [...featured, ...GENRE_DISCOVERY_SECTIONS];
  }

  const matched: DiscoverySectionDefinition[] = [];
  for (const section of GENRE_DISCOVERY_SECTIONS) {
    const aliases = section.aliases.map(normalizeGenreToken);
    if (tokens.some((token) => aliases.includes(token))) {
      matched.push(section);
    }
  }
  return [...featured, ...matched];
}
