import { describe, expect, it } from 'vitest';

import {
  flattenInfiniteSearchPages,
  mergeBookPages,
  nextSearchStartIndex,
  popularityScore,
  rankBooksByPopularity,
} from '@/lib/book-search';
import type { BookSearchResponse, ProviderBook } from '@/lib/types';

function book(
  id: string,
  title = id,
  overrides: Partial<ProviderBook> = {},
): ProviderBook {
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
    averageRating: null,
    ratingsCount: null,
    ...overrides,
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

  it('filters and ranks newest pages for Latest Releases independently of popularity', () => {
    const pages: BookSearchResponse[] = [
      {
        totalItems: 3,
        books: [
          book('academic', 'Journal of Studies', {
            categories: ['Education'],
            publishedDate: '2025-12-01',
            coverImageUrl: 'https://books.google.com/a.jpg',
          }),
          book('fresh', 'Fresh Novel', {
            categories: ['Fiction'],
            publishedDate: '2025-11-01',
            coverImageUrl: 'https://books.google.com/f.jpg',
          }),
          book('popular-old', 'Popular Old', {
            categories: ['Fiction'],
            publishedDate: '2012-01-01',
            coverImageUrl: 'https://books.google.com/p.jpg',
            averageRating: 5,
            ratingsCount: 9999,
          }),
        ],
      },
    ];
    expect(
      flattenInfiniteSearchPages(pages, { rankBy: 'newest' }).map(
        (item) => item.providerVolumeId,
      ),
    ).toEqual(['fresh']);
    expect(
      flattenInfiniteSearchPages(pages, { rankBy: 'popularity' }).map(
        (item) => item.providerVolumeId,
      ),
    ).toEqual(['popular-old', 'academic', 'fresh']);
  });

  it('ranks flattened pages by Google rating signals when requested', () => {
    const pages: BookSearchResponse[] = [
      {
        totalItems: 3,
        books: [
          book('a', 'A', { averageRating: 5, ratingsCount: 2 }),
          book('b', 'B', { averageRating: 4, ratingsCount: 100 }),
        ],
      },
      {
        totalItems: 3,
        books: [book('c', 'C', { averageRating: null, ratingsCount: null })],
      },
    ];
    expect(popularityScore(book('b', 'B', { averageRating: 4, ratingsCount: 100 }))).toBe(
      400,
    );
    expect(
      flattenInfiniteSearchPages(pages, { rankBy: 'popularity' }).map(
        (item) => item.providerVolumeId,
      ),
    ).toEqual(['b', 'a', 'c']);
    expect(
      rankBooksByPopularity([
        book('z', 'Z', { averageRating: 3, ratingsCount: 10 }),
        book('y', 'Y', { averageRating: 3, ratingsCount: 10 }),
      ]).map((item) => item.providerVolumeId),
    ).toEqual(['z', 'y']);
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
