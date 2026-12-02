/**
 * Curated discovery categories for the Libris homepage. These are Google Books
 * subject queries, not Libris activity rankings or objectively trending lists.
 */
export interface DiscoverySectionDefinition {
  id: string;
  title: string;
  /** Tokens that select this section when `genres` is supplied. */
  aliases: readonly string[];
  /** Google Books `q` value for this curated category. */
  query: string;
}

export const DISCOVERY_SECTION_LIMIT = 8;
export const DISCOVERY_FETCH_CONCURRENCY = 3;

export const DEFAULT_DISCOVERY_SECTIONS: readonly DiscoverySectionDefinition[] =
  [
    {
      id: 'popular-fiction',
      title: 'Popular Fiction',
      aliases: ['popular-fiction', 'fiction', 'popular fiction'],
      query: 'subject:fiction',
    },
    {
      id: 'fantasy',
      title: 'Fantasy',
      aliases: ['fantasy'],
      query: 'subject:fantasy',
    },
    {
      id: 'science-fiction',
      title: 'Science Fiction',
      aliases: ['science-fiction', 'sci-fi', 'scifi', 'science fiction'],
      query: 'subject:"science fiction"',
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
      query: 'subject:mystery',
    },
    {
      id: 'romance',
      title: 'Romance',
      aliases: ['romance'],
      query: 'subject:romance',
    },
    {
      id: 'self-help',
      title: 'Self-help',
      aliases: ['self-help', 'self help', 'selfhelp'],
      query: 'subject:"self-help"',
    },
    {
      id: 'technology',
      title: 'Technology',
      aliases: ['technology', 'tech'],
      query: 'subject:technology',
    },
  ] as const;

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
 * Resolves which curated sections to return. With no genres, all defaults are
 * used. With genres, only matching sections are included (preserving default
 * order). Unknown tokens are ignored so a partial interest list still works.
 */
export function resolveDiscoverySections(
  genres: string | undefined,
): DiscoverySectionDefinition[] {
  const tokens = parseGenreTokens(genres);
  if (tokens.length === 0) {
    return [...DEFAULT_DISCOVERY_SECTIONS];
  }

  const matched: DiscoverySectionDefinition[] = [];
  for (const section of DEFAULT_DISCOVERY_SECTIONS) {
    const aliases = section.aliases.map(normalizeGenreToken);
    if (tokens.some((token) => aliases.includes(token))) {
      matched.push(section);
    }
  }
  return matched;
}
