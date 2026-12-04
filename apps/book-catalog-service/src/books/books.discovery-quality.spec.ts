import {
  compareByPopularity,
  dedupeBooks,
  excludeBooksSeenEarlier,
  isDisplayableBook,
  parsePublishedDate,
  popularityScore,
  rankNewestBooks,
  rankPopularBooks,
  rememberBooks,
  selectDiscoveryBooks,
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

    it('keeps dated newest books ahead of undated ones', () => {
      const dated = book({
        providerVolumeId: 'dated',
        publishedDate: '2025-01-01',
      });
      const undated = book({
        providerVolumeId: 'undated',
        publishedDate: null,
      });
      expect(
        rankNewestBooks([undated, dated]).map((row) => row.providerVolumeId),
      ).toEqual(['dated', 'undated']);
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

    it('fills newest shelves with title+author books when covers are scarce', () => {
      const selected = selectDiscoveryBooks(
        [
          book({
            providerVolumeId: 'covered',
            title: 'Covered Book',
            publishedDate: '2025-02-01',
            coverImageUrl: 'https://books.google.com/c.jpg',
          }),
          book({
            providerVolumeId: 'bare',
            title: 'Bare Book',
            publishedDate: '2025-01-01',
            coverImageUrl: null,
          }),
          book({
            providerVolumeId: 'undated-bare',
            title: 'Undated Bare',
            publishedDate: null,
            coverImageUrl: null,
          }),
        ],
        { limit: 2, ranking: 'newest' },
      );
      expect(selected.map((row) => row.providerVolumeId)).toEqual([
        'covered',
        'bare',
      ]);
    });
  });
});
