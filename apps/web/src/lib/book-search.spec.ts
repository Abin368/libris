import { describe, expect, it } from 'vitest';

import {
  flattenInfiniteSearchPages,
  mergeBookPages,
  nextSearchStartIndex,
} from '@/lib/book-search';
import type { BookSearchResponse, ProviderBook } from '@/lib/types';

function book(id: string, title = id): ProviderBook {
  return {
    providerVolumeId: id,
    title,
    authors: ['Author'],
    description: null,
    publisher: null,
    publishedDate: null,
    pageCount: null,
    categories: [],
    language: 'en',
    coverImageUrl: null,
    isbn10: null,
    isbn13: null,
  };
}

describe('book search pagination helpers', () => {
  it('deduplicates by provider volume id when merging pages', () => {
    const { books } = mergeBookPages(
      [book('a'), book('b')],
      [book('b'), book('c')],
    );
    expect(books.map((item) => item.providerVolumeId)).toEqual(['a', 'b', 'c']);
  });

  it('flattens infinite pages without duplicates', () => {
    const pages: BookSearchResponse[] = [
      { totalItems: 30, books: [book('1'), book('2')] },
      { totalItems: 30, books: [book('2'), book('3')] },
    ];
    expect(
      flattenInfiniteSearchPages(pages).map((item) => item.providerVolumeId),
    ).toEqual(['1', '2', '3']);
  });

  it('computes next startIndex and stops at end or empty page', () => {
    expect(
      nextSearchStartIndex(
        { totalItems: 36, books: Array.from({ length: 12 }, (_, i) => book(String(i))) },
        0,
        12,
      ),
    ).toBe(12);

    expect(
      nextSearchStartIndex(
        { totalItems: 20, books: Array.from({ length: 8 }, (_, i) => book(String(i))) },
        12,
        12,
      ),
    ).toBeUndefined();

    expect(
      nextSearchStartIndex({ totalItems: 100, books: [] }, 24, 12),
    ).toBeUndefined();
  });
});
