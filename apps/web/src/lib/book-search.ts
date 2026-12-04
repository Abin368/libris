import { filterAndRankLatestReleases } from '@/lib/latest-releases-quality';
import type { BookSearchResponse, ProviderBook } from '@/lib/types';

export function bookDedupeKey(book: ProviderBook): string {
  return `vol:${book.providerVolumeId}`;
}

/**
 * Deterministic popularity score from Google Books rating signals.
 * Missing metadata scores as 0 — never invents ratings.
 */
export function popularityScore(book: ProviderBook): number {
  const rating =
    typeof book.averageRating === 'number' &&
    Number.isFinite(book.averageRating) &&
    book.averageRating > 0
      ? book.averageRating
      : 0;
  const count =
    typeof book.ratingsCount === 'number' &&
    Number.isFinite(book.ratingsCount) &&
    book.ratingsCount > 0
      ? Math.trunc(book.ratingsCount)
      : 0;
  return rating * count;
}

export function compareByPopularity(a: ProviderBook, b: ProviderBook): number {
  const scoreDiff = popularityScore(b) - popularityScore(a);
  if (scoreDiff !== 0) {
    return scoreDiff;
  }
  const countA =
    typeof a.ratingsCount === 'number' && Number.isFinite(a.ratingsCount)
      ? a.ratingsCount
      : 0;
  const countB =
    typeof b.ratingsCount === 'number' && Number.isFinite(b.ratingsCount)
      ? b.ratingsCount
      : 0;
  if (countB !== countA) {
    return countB - countA;
  }
  const ratingA =
    typeof a.averageRating === 'number' && Number.isFinite(a.averageRating)
      ? a.averageRating
      : 0;
  const ratingB =
    typeof b.averageRating === 'number' && Number.isFinite(b.averageRating)
      ? b.averageRating
      : 0;
  if (ratingB !== ratingA) {
    return ratingB - ratingA;
  }
  // Preserve provider relevance order when rating signals tie or are missing.
  return 0;
}

export function rankBooksByPopularity(books: ProviderBook[]): ProviderBook[] {
  return [...books].sort(compareByPopularity);
}

/**
 * Appends incoming books while skipping duplicates by provider volume id.
 */
export function mergeBookPages(
  existing: ProviderBook[],
  incoming: ProviderBook[],
  seenKeys?: Set<string>,
): { books: ProviderBook[]; seenKeys: Set<string> } {
  const seen = seenKeys ?? new Set(existing.map(bookDedupeKey));
  const books = [...existing];
  for (const book of incoming) {
    const key = bookDedupeKey(book);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    books.push(book);
  }
  return { books, seenKeys: seen };
}

export function flattenInfiniteSearchPages(
  pages: BookSearchResponse[] | undefined,
  options?: { rankBy?: 'none' | 'popularity' | 'newest' },
): ProviderBook[] {
  if (!pages || pages.length === 0) {
    return [];
  }
  let books: ProviderBook[] = [];
  let seen = new Set<string>();
  for (const page of pages) {
    const merged = mergeBookPages(books, page.books, seen);
    books = merged.books;
    seen = merged.seenKeys;
  }
  if (options?.rankBy === 'popularity') {
    return rankBooksByPopularity(books);
  }
  if (options?.rankBy === 'newest') {
    return filterAndRankLatestReleases(books);
  }
  return books;
}

/**
 * Next Google Books startIndex, or undefined when no further page should load.
 * Ends when the provider returns an empty page, or when startIndex covers totalItems.
 */
export function nextSearchStartIndex(
  lastPage: BookSearchResponse,
  lastPageParam: number,
  pageSize: number,
): number | undefined {
  if (lastPage.books.length === 0) {
    return undefined;
  }
  const next = lastPageParam + pageSize;
  if (next >= lastPage.totalItems) {
    return undefined;
  }
  return next;
}
