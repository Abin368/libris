import { detectColdStart } from './cold-start.js';
import type { UserSignals } from './types.js';

function emptySignals(): UserSignals {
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
  };
}

describe('detectColdStart', () => {
  it('flags cold start when library and ratings are sparse', () => {
    const result = detectColdStart(emptySignals(), []);
    expect(result.coldStart).toBe(true);
    expect(result.reasons).toContain('sparse_library');
    expect(result.reasons).toContain('sparse_ratings');
  });

  it('is warm when library and preferences exist', () => {
    const signals = emptySignals();
    signals.libraryBookIds.add('b1');
    signals.preferredGenres.push('fantasy');
    const result = detectColdStart(signals, [
      { bookId: 'b1', rating: 5, hasWrittenReview: false },
    ]);
    expect(result.coldStart).toBe(false);
  });
});