import {
  categoryOverlapsGenres,
  genresToDiscoveryQuery,
  normalizeGenreIds,
} from './genres.js';

describe('genres', () => {
  it('normalizes supported genre ids', () => {
    expect(normalizeGenreIds([' Fantasy ', 'fantasy', 'unknown'])).toEqual([
      'fantasy',
    ]);
  });

  it('builds discovery query tokens', () => {
    expect(genresToDiscoveryQuery(['science-fiction', 'romance'])).toBe(
      'science-fiction,romance',
    );
  });

  it('detects category overlap with genre tokens', () => {
    expect(
      categoryOverlapsGenres(['Science Fiction & Fantasy'], ['science-fiction']),
    ).toBe(true);
    expect(categoryOverlapsGenres(['Cooking'], ['fantasy'])).toBe(false);
  });
});