import {
  compareByPopularity,
  dedupeBooks,
  discoveryRotationOffset,
  excludeBooksSeenEarlier,
  formatReliablePublishedDate,
  isCatalogueOrAcademicRecord,
  isDisplayableBook,
  isReaderFacingBook,
  parsePublishedDate,
  popularityScore,
  prepareNewestCandidates,
  rankNewestBooks,
  rankPopularBooks,
  rememberBooks,
  rememberVolumeIds,
  selectDiscoveryBooks,
  takeRotatedWindow,
} from './books.discovery-quality.js';

const book = (
  overrides: Partial<Parameters<typeof isDisplayableBook>[0]> & {
    providerVolumeId: string;
  },
) => ({
  title: 'A Title',
  authors: ['Author'],
  coverImageUrl: 'https://books.google.com/cover',
  publishedDate: '2024-01-01',
  isbn10: null,
  isbn13: null,
  averageRating: null,
  ratingsCount: null,
  categories: ['Fiction'],
  description: null,
  publisher: null,
  ...overrides,
});

describe('books.discovery-quality', () => {
  describe('isDisplayableBook', () => {
    it('requires title, author, and cover', () => {
      expect(isDisplayableBook(book({ providerVolumeId: 'a' }))).toBe(true);
      expect(
        isDisplayableBook(book({ providerVolumeId: 'b', title: '  ' })),
      ).toBe(false);
      expect(
        isDisplayableBook(book({ providerVolumeId: 'c', authors: [] })),
      ).toBe(false);
      expect(
        isDisplayableBook(
          book({ providerVolumeId: 'd', coverImageUrl: null }),
        ),
      ).toBe(false);
    });
  });

  describe('parsePublishedDate', () => {
    it('parses year, year-month, and full dates', () => {
      expect(parsePublishedDate('2024')).toBe(Date.UTC(2024, 0, 1));
      expect(parsePublishedDate('2024-06')).toBe(Date.UTC(2024, 5, 1));
      expect(parsePublishedDate('2024-06-15')).toBe(Date.UTC(2024, 5, 15));
    });

    it('returns null for missing or invalid dates without inventing values', () => {
      expect(parsePublishedDate(null)).toBeNull();
      expect(parsePublishedDate('')).toBeNull();
      expect(parsePublishedDate('soon')).toBeNull();
      expect(parsePublishedDate('2024-13-01')).toBeNull();
      expect(parsePublishedDate('2024-02-31')).toBeNull();
      expect(formatReliablePublishedDate(null)).toBeNull();
      expect(formatReliablePublishedDate('2024-06-15')).toBe('2024-06');
    });
  });

  describe('dedupe and popularity', () => {
    it('dedupes by volume id, ISBN, and title+author', () => {
      const books = dedupeBooks([
        book({
          providerVolumeId: 'a',
          isbn13: '9780000000001',
        }),
        book({
          providerVolumeId: 'b',
          isbn13: '978-0000000001',
        }),
        book({
          providerVolumeId: 'c',
          title: 'Same Title',
          authors: ['Same Author'],
        }),
        book({
          providerVolumeId: 'd',
          title: 'Same Title',
          authors: ['Same Author'],
        }),
        book({ providerVolumeId: 'e', title: 'Other' }),
      ]);
      expect(books.map((row) => row.providerVolumeId)).toEqual(['a', 'c', 'e']);
    });

    it('scores and ranks by ratingsCount × averageRating deterministically', () => {
      const low = book({
        providerVolumeId: 'low',
        averageRating: 5,
        ratingsCount: 10,
      });
      const high = book({
        providerVolumeId: 'high',
        averageRating: 4,
        ratingsCount: 1000,
      });
      const missing = book({
        providerVolumeId: 'missing',
        averageRating: null,
        ratingsCount: null,
      });

      expect(popularityScore(high)).toBe(4000);
      expect(popularityScore(low)).toBe(50);
      expect(popularityScore(missing)).toBe(0);
      expect(compareByPopularity(high, low)).toBeLessThan(0);
      expect(
        rankPopularBooks([missing, low, high]).map((row) => row.providerVolumeId),
      ).toEqual(['high', 'low', 'missing']);
    });

    it('keeps dated newest books ahead of undated ones and sorts by date', () => {
      const older = book({
        providerVolumeId: 'older',
        publishedDate: '2024-01-01',
      });
      const newer = book({
        providerVolumeId: 'newer',
        publishedDate: '2025-06-01',
      });
      const undated = book({
        providerVolumeId: 'undated',
        publishedDate: null,
      });
      expect(
        rankNewestBooks([undated, older, newer]).map((row) => row.providerVolumeId),
      ).toEqual(['newer', 'older', 'undated']);
    });

    it('selects displayable ranked books and excludes earlier shelves', () => {
      const selected = selectDiscoveryBooks(
        [
          book({
            providerVolumeId: 'skip',
            coverImageUrl: null,
            averageRating: 5,
            ratingsCount: 9999,
          }),
          book({
            providerVolumeId: 'keep',
            averageRating: 4.2,
            ratingsCount: 500,
          }),
          book({
            providerVolumeId: 'keep',
            averageRating: 4.2,
            ratingsCount: 500,
          }),
        ],
        { limit: 8, ranking: 'popularity' },
      );
      expect(selected.map((row) => row.providerVolumeId)).toEqual(['keep']);

      const seen = new Set<string>();
      rememberBooks(seen, selected);
      expect(
        excludeBooksSeenEarlier(
          [book({ providerVolumeId: 'keep' }), book({ providerVolumeId: 'other' })],
          seen,
        ).map((row) => row.providerVolumeId),
      ).toEqual(['other']);
    });

    it('filters catalogue or academic newest records and prefers recent fiction', () => {
      const now = Date.UTC(2026, 0, 1);
      const academic = book({
        providerVolumeId: 'academic',
        title: 'Journal of Modern Studies',
        categories: ['Education'],
        publishedDate: '2025-12-01',
      });
      const oldFiction = book({
        providerVolumeId: 'old',
        title: 'Classic Tale',
        categories: ['Fiction'],
        publishedDate: '2010-01-01',
      });
      const recentFiction = book({
        providerVolumeId: 'fresh',
        title: 'Fresh Novel',
        categories: ['Fiction / Fantasy'],
        publishedDate: '2025-11-01',
      });

      expect(isCatalogueOrAcademicRecord(academic)).toBe(true);
      expect(isReaderFacingBook(recentFiction)).toBe(true);

      const ranked = prepareNewestCandidates(
        [academic, oldFiction, recentFiction],
        now,
      );
      expect(ranked.map((row) => row.providerVolumeId)).toEqual(['fresh']);
    });

    it('broadens newest selection carefully when preferred recent pool is thin', () => {
      const selected = selectDiscoveryBooks(
        [
          book({
            providerVolumeId: 'covered-old-reader',
            title: 'Older Fantasy',
            categories: ['Fantasy'],
            publishedDate: '2018-01-01',
            coverImageUrl: 'https://books.google.com/c.jpg',
          }),
          book({
            providerVolumeId: 'bare-recent',
            title: 'Bare Recent',
            categories: ['Fiction'],
            publishedDate: '2025-01-01',
            coverImageUrl: null,
          }),
        ],
        { limit: 2, ranking: 'newest', sectionId: 'latest-releases' },
      );
      // Prefer covered reader-facing over bare recent when preferred window is empty.
      expect(selected.map((row) => row.providerVolumeId)).toEqual([
        'covered-old-reader',
      ]);
    });

    it('rotates newest shelves deterministically by session seed', () => {
      const pool = Array.from({ length: 12 }, (_, index) =>
        book({
          providerVolumeId: `vol-${index}`,
          title: `Title ${index}`,
          publishedDate: `2025-${String((index % 9) + 1).padStart(2, '0')}-01`,
          categories: ['Fiction'],
        }),
      );

      const first = selectDiscoveryBooks(pool, {
        limit: 4,
        ranking: 'newest',
        sessionSeed: 'seed-a',
        rotation: 0,
        sectionId: 'latest-releases',
      });
      const second = selectDiscoveryBooks(pool, {
        limit: 4,
        ranking: 'newest',
        sessionSeed: 'seed-b',
        rotation: 0,
        sectionId: 'latest-releases',
      });
      const rotated = selectDiscoveryBooks(pool, {
        limit: 4,
        ranking: 'newest',
        sessionSeed: 'seed-a',
        rotation: 3,
        sectionId: 'latest-releases',
      });

      expect(first).toHaveLength(4);
      expect(second).toHaveLength(4);
      expect(
        first.map((row) => row.providerVolumeId).join(','),
      ).not.toEqual(second.map((row) => row.providerVolumeId).join(','));
      expect(
        first.map((row) => row.providerVolumeId).join(','),
      ).not.toEqual(rotated.map((row) => row.providerVolumeId).join(','));

      const offset = discoveryRotationOffset(
        12,
        4,
        'seed-a',
        0,
        'latest-releases',
      );
      expect(takeRotatedWindow(pool, 4, offset)).toHaveLength(4);
    });

    it('excludes recently shown volume ids before shelf assembly helpers', () => {
      const seen = new Set<string>();
      rememberVolumeIds(seen, ['recent-1', 'recent-2']);
      expect(
        excludeBooksSeenEarlier(
          [
            book({ providerVolumeId: 'recent-1' }),
            book({ providerVolumeId: 'fresh' }),
          ],
          seen,
        ).map((row) => row.providerVolumeId),
      ).toEqual(['fresh']);
    });

    it('keeps popularity ranking independent of newest quality filters', () => {
      const academicPopular = book({
        providerVolumeId: 'academic-popular',
        title: 'Journal of Popular Computing',
        categories: ['Computers'],
        averageRating: 5,
        ratingsCount: 9000,
        publishedDate: '2025-01-01',
      });
      const mildFiction = book({
        providerVolumeId: 'mild-fiction',
        title: 'Quiet Story',
        categories: ['Fiction'],
        averageRating: 4,
        ratingsCount: 10,
        publishedDate: '2025-01-01',
      });

      const popular = selectDiscoveryBooks([academicPopular, mildFiction], {
        limit: 2,
        ranking: 'popularity',
        sectionId: 'popular-books',
      });
      expect(popular.map((row) => row.providerVolumeId)).toEqual([
        'academic-popular',
        'mild-fiction',
      ]);

      const newest = selectDiscoveryBooks([academicPopular, mildFiction], {
        limit: 2,
        ranking: 'newest',
        sectionId: 'latest-releases',
      });
      expect(newest.map((row) => row.providerVolumeId)).toEqual([
        'mild-fiction',
      ]);
    });
  });
});
