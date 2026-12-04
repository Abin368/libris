/**
 * Curated discovery categories mirrored from book-catalog-service.
 * Used for /discover/[category] routes and “View more” links.
 * Queries must stay aligned with backend DEFAULT_DISCOVERY_SECTIONS.
 */
export type DiscoveryOrderBy = 'relevance' | 'newest';
export type DiscoveryRankBy = 'none' | 'popularity' | 'newest';

export interface DiscoveryCategory {
  /** Stable section id from the discovery API. */
  id: string;
  /** URL slug for /discover/[category]. */
  slug: string;
  title: string;
  /** Google Books `q` value — same as discovery shelf query. */
  query: string;
  /** Tokens that resolve to this category (id, slug, aliases). */
  aliases: readonly string[];
  /** Forwarded to GET /api/books/search as orderBy when set. */
  orderBy?: DiscoveryOrderBy;
  /**
   * Client-side ranking for accumulated infinite-scroll results.
   * `popularity` uses Google averageRating × ratingsCount (not a global chart).
   */
  rankBy?: DiscoveryRankBy;
  /** Short honest blurb for the category page. */
  description?: string;
}

export const DISCOVERY_CATEGORIES: readonly DiscoveryCategory[] = [
  {
    id: 'latest-releases',
    slug: 'latest-releases',
    title: 'Latest Releases',
    query: 'fiction',
    aliases: [
      'latest-releases',
      'latest',
      'newest',
      'new-releases',
      'new releases',
    ],
    orderBy: 'newest',
    rankBy: 'newest',
    description:
      'Reader-facing recent titles from Google Books (orderBy=newest), ranked by reliable publication dates when available. Google Books is not a complete global new-release feed — academic and catalogue records are filtered when possible. Volumes without a usable publication date are not labelled as new releases.',
  },
  {
    id: 'popular-books',
    slug: 'popular',
    title: 'Popular Books',
    query: 'subject:fiction',
    aliases: ['popular-books', 'popular', 'bestsellers'],
    orderBy: 'relevance',
    rankBy: 'popularity',
    description:
      'Ranked from Google Books relevance results using available ratings (ratings count × average rating). This is not a definitive global popularity ranking.',
  },
  {
    id: 'popular-fiction',
    slug: 'fiction',
    title: 'New Fiction',
    query: 'fiction',
    aliases: ['popular-fiction', 'fiction', 'popular fiction', 'new fiction'],
    orderBy: 'newest',
    description:
      'Recently published fiction from Google Books (orderBy=newest).',
  },
  {
    id: 'fantasy',
    slug: 'fantasy',
    title: 'Fantasy',
    query: 'fantasy',
    aliases: ['fantasy'],
    orderBy: 'newest',
    description:
      'Recently published fantasy from Google Books (orderBy=newest).',
  },
  {
    id: 'science-fiction',
    slug: 'science-fiction',
    title: 'Science Fiction',
    query: 'science fiction',
    aliases: ['science-fiction', 'sci-fi', 'scifi', 'science fiction'],
    orderBy: 'newest',
    description:
      'Recently published science fiction from Google Books (orderBy=newest).',
  },
  {
    id: 'mystery-thriller',
    slug: 'mystery',
    title: 'Mystery and Thriller',
    query: 'mystery',
    aliases: [
      'mystery-thriller',
      'mystery',
      'thriller',
      'mystery and thriller',
    ],
    orderBy: 'newest',
    description:
      'Recently published mystery and thriller titles from Google Books (orderBy=newest).',
  },
  {
    id: 'romance',
    slug: 'romance',
    title: 'Romance',
    query: 'romance',
    aliases: ['romance'],
    orderBy: 'newest',
    description:
      'Recently published romance from Google Books (orderBy=newest).',
  },
  {
    id: 'self-help',
    slug: 'self-help',
    title: 'Self-help',
    query: 'self help',
    aliases: ['self-help', 'self help', 'selfhelp'],
    orderBy: 'newest',
    description:
      'Recently published self-help titles from Google Books (orderBy=newest).',
  },
  {
    id: 'technology',
    slug: 'technology',
    title: 'Technology',
    query: 'technology',
    aliases: ['technology', 'tech'],
    orderBy: 'newest',
    description:
      'Recently published technology titles from Google Books (orderBy=newest).',
  },
] as const;

export const DISCOVERY_CATEGORY_PAGE_SIZE = 12;

/**
 * Google Books `volumes.list` caps `maxResults` at 40 per request.
 * Deep `startIndex` pages may return fewer (or empty) results even when
 * `totalItems` looks higher — treat an empty page as the end of results.
 */
export const GOOGLE_BOOKS_MAX_RESULTS_PER_PAGE = 40;

function normalizeCategoryToken(value: string): string {
  return value.trim().toLowerCase().replace(/_/g, '-').replace(/\s+/g, ' ');
}

export function resolveDiscoveryCategory(
  categoryParam: string | undefined,
): DiscoveryCategory | null {
  if (!categoryParam) {
    return null;
  }
  const token = normalizeCategoryToken(decodeURIComponent(categoryParam));
  if (!token) {
    return null;
  }

  for (const category of DISCOVERY_CATEGORIES) {
    if (category.slug === token || category.id === token) {
      return category;
    }
    if (category.aliases.some((alias) => normalizeCategoryToken(alias) === token)) {
      return category;
    }
  }
  return null;
}

export function discoveryCategoryHref(sectionId: string): string | null {
  const category = resolveDiscoveryCategory(sectionId);
  if (!category) {
    return null;
  }
  return `/discover/${encodeURIComponent(category.slug)}`;
}
