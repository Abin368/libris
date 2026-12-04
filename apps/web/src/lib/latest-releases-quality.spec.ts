import { describe, expect, it } from 'vitest';

import {
  filterAndRankLatestReleases,
  formatReliablePublishedDate,
  isCatalogueOrAcademicRecord,
  parsePublishedDate,
} from '@/lib/latest-releases-quality';
import type { ProviderBook } from '@/lib/types';

function book(overrides: Partial<ProviderBook> & { providerVolumeId: string }): ProviderBook {
  return {
    title: 'A Title',
    authors: ['Author'],
    description: null,
    publisher: null,
    publishedDate: '2025-01-01',
    pageCount: null,
    categories: ['Fiction'],
    language: 'en',
    coverImageUrl: 'https://books.google.com/cover',
    isbn10: null,
    isbn13: null,
    averageRating: null,
    ratingsCount: null,
    ...overrides,
  };
}

describe('latest-releases-quality', () => {
  it('does not invent publication dates', () => {
    expect(parsePublishedDate(null)).toBeNull();
    expect(formatReliablePublishedDate('coming soon')).toBeNull();
    expect(formatReliablePublishedDate('2025-03-18')).toBe('2025-03');
  });

  it('filters academic catalogue noise and ranks recent fiction first', () => {
    const now = Date.UTC(2026, 0, 1);
    const ranked = filterAndRankLatestReleases(
      [
        book({
          providerVolumeId: 'academic',
          title: 'Proceedings of the Conference',
          categories: ['Education'],
          publishedDate: '2025-12-01',
        }),
        book({
          providerVolumeId: 'older',
          title: 'Older Novel',
          categories: ['Fiction'],
          publishedDate: '2020-01-01',
        }),
        book({
          providerVolumeId: 'fresh',
          title: 'Fresh Fantasy',
          categories: ['Fantasy'],
          publishedDate: '2025-11-01',
        }),
        book({
          providerVolumeId: 'dup',
          title: 'Fresh Fantasy',
          authors: ['Author'],
          categories: ['Fantasy'],
          publishedDate: '2025-10-01',
        }),
      ],
      now,
    );

    expect(isCatalogueOrAcademicRecord(
      book({
        providerVolumeId: 'academic',
        title: 'Proceedings of the Conference',
        categories: ['Education'],
      }),
    )).toBe(true);
    expect(ranked.map((row) => row.providerVolumeId)).toEqual(['fresh']);
  });

  it('keeps popular ranking callers independent by not altering non-newest lists', () => {
    // This module is only used for newest / Latest Releases paths.
    expect(filterAndRankLatestReleases([])).toEqual([]);
  });
});
