import type { ProviderBook } from '@/lib/types';

export type RecommendationProvider = 'google-books' | 'libris';

export type RecommendationSectionKind =
  | 'personalized'
  | 'similar'
  | 'popular'
  | 'discover';

export interface RecommendationItem {
  id: string;
  bookId: string | null;
  provider: RecommendationProvider;
  providerVolumeId: string | null;
  title: string;
  authors: string[];
  categories: string[];
  coverImageUrl: string | null;
  language: string | null;
  score: number;
  explanation: string;
  reasons: string[];
  section: RecommendationSectionKind;
}

export interface RecommendationListResponse {
  items: RecommendationItem[];
  total: number;
  limit: number;
  offset: number;
  generatedAt: string;
  cacheHit: boolean;
  coldStart: boolean;
}

export interface ListRecommendationsParams {
  limit?: number;
  offset?: number;
  genre?: string;
}

export type UpdateProfileInput = {
  displayName?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  preferredGenres?: string[];
};

/** Stable client-side dedupe key across recommendation sections. */
export function recommendationDedupeKey(item: RecommendationItem): string {
  if (item.providerVolumeId) {
    return `vol:${item.providerVolumeId}`;
  }
  if (item.bookId) {
    return `book:${item.bookId}`;
  }
  return `rec:${item.id}`;
}

export function recommendationDetailHref(
  item: RecommendationItem,
): string | null {
  if (item.providerVolumeId) {
    return `/books/provider/google-books/${encodeURIComponent(item.providerVolumeId)}`;
  }
  if (item.bookId) {
    return `/books/${encodeURIComponent(item.bookId)}`;
  }
  return null;
}

export function recommendationItemToProviderBook(
  item: RecommendationItem,
): ProviderBook | null {
  if (!item.providerVolumeId) {
    return null;
  }
  return {
    providerVolumeId: item.providerVolumeId,
    title: item.title,
    authors: item.authors,
    description: null,
    publisher: null,
    publishedDate: null,
    pageCount: null,
    categories: item.categories,
    language: item.language,
    coverImageUrl: item.coverImageUrl,
    isbn10: null,
    isbn13: null,
  };
}

export function mergeRecommendationPages(
  existing: RecommendationItem[],
  incoming: RecommendationItem[],
  seenKeys: Set<string>,
): { items: RecommendationItem[]; seenKeys: Set<string> } {
  const next = [...existing];
  for (const item of incoming) {
    const key = recommendationDedupeKey(item);
    if (seenKeys.has(key)) {
      continue;
    }
    seenKeys.add(key);
    next.push(item);
  }
  return { items: next, seenKeys };
}