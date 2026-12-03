import {
  AUTHOR_MATCH,
  GENRE_PREF_MATCH,
  NEGATIVE_RATING_PENALTY,
  POPULARITY,
} from './scoring-weights.js';
import { scoreBook } from './score-book.js';
import type { CandidateBook, UserSignals } from './types.js';

function baseSignals(overrides: Partial<UserSignals> = {}): UserSignals {
  return {
    preferredGenres: [],
    affinityGenres: [],
    positiveAuthors: [],
    majorityLanguage: null,
    highRatedCategories: [],
    lowRatedCategories: [],
    readingListMeta: [],
    completedMeta: [],
    libraryBookIds: new Set(),
    libraryVolumeIds: new Set(),
    libraryTitleAuthorKeys: new Set(),
    ...overrides,
  };
}

function candidate(overrides: Partial<CandidateBook> = {}): CandidateBook {
  return {
    id: 'vol-1',
    bookId: null,
    provider: 'google-books',
    providerVolumeId: 'vol-1',
    title: 'Test Book',
    authors: ['Author A'],
    categories: ['Fantasy'],
    coverImageUrl: null,
    language: 'en',
    ...overrides,
  };
}

describe('scoreBook', () => {
  it('scores genre preference overlap', () => {
    const result = scoreBook(
      candidate({ categories: ['Fantasy'] }),
      baseSignals({ preferredGenres: ['fantasy'] }),
      { section: 'personalized' },
    );
    expect(result.score).toBeGreaterThan(0);
    expect(result.reasons).toContain('genre_pref');
    expect(result.signalWeights.genre_pref).toBe(GENRE_PREF_MATCH);
  });

  it('skips missing metadata without punishing', () => {
    const withPrefs = scoreBook(
      candidate({ categories: [] }),
      baseSignals({ preferredGenres: ['fantasy'] }),
      { section: 'personalized' },
    );
    const bare = scoreBook(
      candidate({ categories: [] }),
      baseSignals(),
      { section: 'personalized' },
    );
    expect(withPrefs.score).toBe(bare.score);
    expect(withPrefs.score).toBe(0);
  });

  it('applies negative rating penalty', () => {
    const result = scoreBook(
      candidate({ categories: ['Horror'] }),
      baseSignals({ lowRatedCategories: ['Horror'] }),
      { section: 'personalized' },
    );
    expect(result.reasons).toContain('negative_rating');
    expect(result.signalWeights.negative_rating).toBe(NEGATIVE_RATING_PENALTY);
  });

  it('uses popularity when enough ratings', () => {
    const result = scoreBook(
      candidate({
        popularityScore: 0.8,
        popularityRatingCount: 5,
      }),
      baseSignals(),
      { section: 'popular' },
    );
    expect(result.reasons).toContain('popularity');
    expect(result.signalWeights.popularity).toBeCloseTo(POPULARITY * 0.8, 5);
  });

  it('matches authors from positive set', () => {
    const result = scoreBook(
      candidate({ authors: ['Tolkien'] }),
      baseSignals({ positiveAuthors: ['Tolkien'] }),
      { section: 'personalized' },
    );
    expect(result.reasons).toContain('author_match');
    expect(result.signalWeights.author_match).toBe(AUTHOR_MATCH);
  });

  it('clamps score to [0, 1]', () => {
    const result = scoreBook(
      candidate({
        categories: ['Fantasy', 'Fiction'],
        popularityScore: 1,
        popularityRatingCount: 10,
      }),
      baseSignals({
        preferredGenres: ['fantasy'],
        affinityGenres: ['fiction'],
        positiveAuthors: ['Author A'],
        majorityLanguage: 'en',
        highRatedCategories: ['Fantasy'],
        readingListMeta: [
          {
            bookId: 'b1',
            providerVolumeId: null,
            title: 'Ref',
            authors: ['Author A'],
            categories: ['Fantasy'],
            language: 'en',
            status: 'WANT_TO_READ',
          },
        ],
        completedMeta: [],
      }),
      { section: 'personalized' },
    );
    expect(result.score).toBeLessThanOrEqual(1);
    expect(result.score).toBeGreaterThanOrEqual(0);
  });
});