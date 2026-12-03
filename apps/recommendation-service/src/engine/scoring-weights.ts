/**
 * Scoring weights for Libris recommendations (rule-based, not ML).
 *
 * Positive components are summed, then divided by the maximum achievable sum
 * for signals present on this user (missing metadata skips a component — never
 * punishes). The result is clamped to [0, 1].
 *
 * @see apps/recommendation-service/README.md
 */
export const GENRE_PREF_MATCH = 0.28;
export const GENRE_AFFINITY_MATCH = 0.22;
export const AUTHOR_MATCH = 0.18;
export const LANGUAGE_MATCH = 0.05;
export const RATING_AFFINITY = 0.12;
export const NEGATIVE_RATING_PENALTY = -0.08;
export const READING_LIST_SIMILARITY = 0.1;
export const POPULARITY = 0.15;

/** Minimum community ratings before popularityScore is trusted. */
export const MIN_RATINGS_FOR_POPULARITY = 3;

export const POSITIVE_WEIGHT_SUM =
  GENRE_PREF_MATCH +
  GENRE_AFFINITY_MATCH +
  AUTHOR_MATCH +
  LANGUAGE_MATCH +
  RATING_AFFINITY +
  READING_LIST_SIMILARITY +
  POPULARITY;