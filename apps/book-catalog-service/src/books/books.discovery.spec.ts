import {
  DEFAULT_DISCOVERY_SECTIONS,
  FEATURED_DISCOVERY_SECTIONS,
  GENRE_DISCOVERY_SECTIONS,
  parseGenreTokens,
  resolveDiscoverySections,
} from './books.discovery.js';

describe('books.discovery', () => {
  describe('parseGenreTokens', () => {
    it('returns an empty list when genres are absent', () => {
      expect(parseGenreTokens(undefined)).toEqual([]);
    });

    it('splits, trims, lowercases and deduplicates tokens', () => {
      expect(parseGenreTokens(' Fantasy, fantasy, SCI-FI , Romance ')).toEqual([
        'fantasy',
        'sci-fi',
        'romance',
      ]);
    });
  });

  describe('resolveDiscoverySections', () => {
    it('returns featured shelves then all curated genres when genres are omitted', () => {
      expect(resolveDiscoverySections(undefined)).toEqual([
        ...DEFAULT_DISCOVERY_SECTIONS,
      ]);
      expect(resolveDiscoverySections(undefined).map((s) => s.id)).toEqual([
        'latest-releases',
        'popular-books',
        'popular-fiction',
        'fantasy',
        'science-fiction',
        'mystery-thriller',
        'romance',
        'self-help',
        'technology',
      ]);
      expect(FEATURED_DISCOVERY_SECTIONS).toHaveLength(2);
      expect(GENRE_DISCOVERY_SECTIONS).toHaveLength(7);
    });

    it('always keeps featured shelves and filters genre sections', () => {
      const sections = resolveDiscoverySections('romance,fantasy,unknown');
      expect(sections.map((s) => s.id)).toEqual([
        'latest-releases',
        'popular-books',
        'fantasy',
        'romance',
      ]);
    });

    it('matches aliases such as sci-fi and self help', () => {
      const sections = resolveDiscoverySections('sci-fi,self help');
      expect(sections.map((s) => s.id)).toEqual([
        'latest-releases',
        'popular-books',
        'science-fiction',
        'self-help',
      ]);
    });

    it('still returns featured shelves when no genre tokens match', () => {
      expect(resolveDiscoverySections('cooking,travel').map((s) => s.id)).toEqual(
        ['latest-releases', 'popular-books'],
      );
    });

    it('configures latest releases with orderBy=newest', () => {
      const latest = FEATURED_DISCOVERY_SECTIONS.find(
        (section) => section.id === 'latest-releases',
      );
      expect(latest).toMatchObject({
        orderBy: 'newest',
        ranking: 'newest',
        query: 'fiction',
      });
    });

    it('configures popular books with popularity ranking', () => {
      const popular = FEATURED_DISCOVERY_SECTIONS.find(
        (section) => section.id === 'popular-books',
      );
      expect(popular).toMatchObject({
        orderBy: 'relevance',
        ranking: 'popularity',
        query: 'subject:fiction',
      });
    });

    it('configures interest genre shelves with orderBy=newest', () => {
      for (const section of GENRE_DISCOVERY_SECTIONS) {
        expect(section).toMatchObject({
          orderBy: 'newest',
          ranking: 'newest',
        });
      }
      expect(
        GENRE_DISCOVERY_SECTIONS.find((section) => section.id === 'popular-fiction')
          ?.title,
      ).toBe('New Fiction');
    });
  });
});
