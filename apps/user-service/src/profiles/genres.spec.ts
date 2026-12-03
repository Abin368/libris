import {
  PREFERRED_GENRES_MAX,
  SUPPORTED_GENRE_IDS,
  isSupportedGenreId,
  normalizePreferredGenres,
  preferredGenresEqual,
} from './genres.js';

describe('genres', () => {
  describe('isSupportedGenreId', () => {
    it.each([...SUPPORTED_GENRE_IDS])('accepts the canonical id %s', (id) => {
      expect(isSupportedGenreId(id)).toBe(true);
    });

    it.each(['unknown-genre', '', 'FANTASY', ' sci-fi '])(
      'rejects unsupported token %j',
      (value) => {
        expect(isSupportedGenreId(value)).toBe(false);
      },
    );
  });

  describe('normalizePreferredGenres', () => {
    it('lowercases, trims, deduplicates and preserves first-seen order', () => {
      const result = normalizePreferredGenres([
        ' Fantasy ',
        'SCIENCE-FICTION',
        'fantasy',
        'Mystery',
        'mystery',
      ]);

      expect(result).toEqual(['fantasy', 'science-fiction', 'mystery']);
    });

    it('drops unknown tokens without throwing', () => {
      expect(
        normalizePreferredGenres(['fantasy', 'not-a-genre', 'romance']),
      ).toEqual(['fantasy', 'romance']);
    });

    it('returns an empty list for an empty input', () => {
      expect(normalizePreferredGenres([])).toEqual([]);
    });
  });

  describe('preferredGenresEqual', () => {
    it('compares lists positionally', () => {
      expect(preferredGenresEqual(['fantasy', 'mystery'], ['fantasy', 'mystery'])).toBe(
        true,
      );
      expect(preferredGenresEqual(['fantasy'], ['fantasy', 'mystery'])).toBe(
        false,
      );
      expect(preferredGenresEqual(['fantasy', 'mystery'], ['mystery', 'fantasy'])).toBe(
        false,
      );
    });
  });

  it('caps supported genres at the catalogue size', () => {
    expect(PREFERRED_GENRES_MAX).toBe(SUPPORTED_GENRE_IDS.length);
  });
});