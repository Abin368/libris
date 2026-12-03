/**
 * Curated discovery categories mirrored from book-catalog-service.
 * Used for /discover/[category] routes and “View more” links.
 * Queries must stay aligned with backend DEFAULT_DISCOVERY_SECTIONS.
 */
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
}

export const DISCOVERY_CATEGORIES: readonly DiscoveryCategory[] = [
  {
    id: 'popular-fiction',
    slug: 'fiction',
    title: 'Popular Fiction',
    query: 'subject:fiction',
    aliases: ['popular-fiction', 'fiction', 'popular fiction'],
  },
  {
    id: 'fantasy',
    slug: 'fantasy',
    title: 'Fantasy',
    query: 'subject:fantasy',
    aliases: ['fantasy'],
  },
  {
    id: 'science-fiction',
    slug: 'science-fiction',
    title: 'Science Fiction',
    query: 'subject:"science fiction"',
    aliases: ['science-fiction', 'sci-fi', 'scifi', 'science fiction'],
  },
  {
    id: 'mystery-thriller',
    slug: 'mystery',
    title: 'Mystery and Thriller',
    query: 'subject:mystery',
    aliases: [
      'mystery-thriller',
      'mystery',
      'thriller',
      'mystery and thriller',
    ],
  },
  {
    id: 'romance',
    slug: 'romance',
    title: 'Romance',
    query: 'subject:romance',
    aliases: ['romance'],
  },
  {
    id: 'self-help',
    slug: 'self-help',
    title: 'Self-help',
    query: 'subject:"self-help"',
    aliases: ['self-help', 'self help', 'selfhelp'],
  },
  {
    id: 'technology',
    slug: 'technology',
    title: 'Technology',
    query: 'subject:technology',
    aliases: ['technology', 'tech'],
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
