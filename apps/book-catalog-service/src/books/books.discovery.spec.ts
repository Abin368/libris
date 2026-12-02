import {
  DEFAULT_DISCOVERY_SECTIONS,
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
    it('returns all curated defaults when genres are omitted', () => {
      expect(resolveDiscoverySections(undefined)).toEqual([
        ...DEFAULT_DISCOVERY_SECTIONS,
      ]);
      expect(resolveDiscoverySections(undefined).map((s) => s.id)).toEqual([
        'popular-fiction',
        'fantasy',
        'science-fiction',
        'mystery-thriller',
        'romance',
        'self-help',
        'technology',
      ]);
    });

    it('filters to matching sections and preserves default order', () => {
      const sections = resolveDiscoverySections('romance,fantasy,unknown');
      expect(sections.map((s) => s.id)).toEqual(['fantasy', 'romance']);
    });

    it('matches aliases such as sci-fi and self help', () => {
      const sections = resolveDiscoverySections('sci-fi,self help');
      expect(sections.map((s) => s.id)).toEqual([
        'science-fiction',
        'self-help',
      ]);
    });

    it('returns an empty list when no tokens match', () => {
      expect(resolveDiscoverySections('cooking,travel')).toEqual([]);
    });
  });
});
