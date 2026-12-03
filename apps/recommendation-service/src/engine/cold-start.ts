import type { UserRating, UserSignals } from './types.js';

const MIN_LIBRARY_FOR_PERSONALIZED = 1;
const MIN_RATINGS_FOR_PERSONALIZED = 1;

export interface ColdStartResult {
  coldStart: boolean;
  reasons: string[];
}

export function detectColdStart(
  signals: UserSignals,
  ratings: readonly UserRating[],
): ColdStartResult {
  const reasons: string[] = [];
  const librarySize = signals.libraryBookIds.size;
  const ratingCount = ratings.length;
  const hasPrefs = signals.preferredGenres.length > 0;

  if (librarySize < MIN_LIBRARY_FOR_PERSONALIZED) {
    reasons.push('sparse_library');
  }
  if (ratingCount < MIN_RATINGS_FOR_PERSONALIZED) {
    reasons.push('sparse_ratings');
  }
  if (!hasPrefs && signals.affinityGenres.length === 0) {
    reasons.push('no_genre_signals');
  }

  return {
    coldStart: reasons.length >= 2,
    reasons,
  };
}