import type { BookSearchResponse, ProviderBook } from '@/lib/types';

export function bookDedupeKey(book: ProviderBook): string {
  return `vol:${book.providerVolumeId}`;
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
