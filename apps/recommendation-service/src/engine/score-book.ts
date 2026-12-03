import { categoryOverlapsGenres } from './genres.js';
import {
  AUTHOR_MATCH,
  GENRE_AFFINITY_MATCH,
  GENRE_PREF_MATCH,
  LANGUAGE_MATCH,
  MIN_RATINGS_FOR_POPULARITY,
  NEGATIVE_RATING_PENALTY,
  POPULARITY,
  RATING_AFFINITY,
  READING_LIST_SIMILARITY,
} from './scoring-weights.js';
import type {
  CandidateBook,
  ExplanationCode,
  ScoreContext,
  ScoredRecommendation,
  UserSignals,
} from './types.js';

function authorOverlap(
  candidateAuthors: readonly string[],
  positiveAuthors: readonly string[],
): boolean {
  if (candidateAuthors.length === 0 || positiveAuthors.length === 0) {
    return false;
  }
  const normalized = new Set(
    positiveAuthors.map((a) => a.trim().toLowerCase()),
  );
  return candidateAuthors.some((a) => normalized.has(a.trim().toLowerCase()));
}

function categoryOverlap(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length === 0 || b.length === 0) {
    return false;
  }
  const setB = new Set(b.map((c) => c.trim().toLowerCase()));
  return a.some((c) => setB.has(c.trim().toLowerCase()));
}

function readingListSimilar(
  candidate: CandidateBook,
  signals: UserSignals,
): boolean {
  const refs = [
    ...signals.readingListMeta,
    ...signals.completedMeta.filter(
      (b) => b.status === 'CURRENTLY_READING' || b.status === 'WANT_TO_READ',
    ),
  ];
  for (const ref of refs) {
    if (authorOverlap(candidate.authors, ref.authors)) {
      return true;
    }
    if (categoryOverlap(candidate.categories, ref.categories)) {
      return true;
    }
  }
  return false;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function roundScore(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

export function scoreBook(
  candidate: CandidateBook,
  signals: UserSignals,
  context: ScoreContext,
): ScoredRecommendation {
  let raw = 0;
  let maxPossible = 0;
  const signalWeights: Partial<Record<ExplanationCode, number>> = {};
  const reasons: ExplanationCode[] = [];

  if (signals.preferredGenres.length > 0 && candidate.categories.length > 0) {
    maxPossible += GENRE_PREF_MATCH;
    if (categoryOverlapsGenres(candidate.categories, signals.preferredGenres)) {
      raw += GENRE_PREF_MATCH;
      signalWeights.genre_pref = GENRE_PREF_MATCH;
      reasons.push('genre_pref');
    }
  }

  if (signals.affinityGenres.length > 0 && candidate.categories.length > 0) {
    maxPossible += GENRE_AFFINITY_MATCH;
    if (categoryOverlapsGenres(candidate.categories, signals.affinityGenres)) {
      raw += GENRE_AFFINITY_MATCH;
      signalWeights.genre_affinity = GENRE_AFFINITY_MATCH;
      reasons.push('genre_affinity');
    }
  }

  if (signals.positiveAuthors.length > 0 && candidate.authors.length > 0) {
    maxPossible += AUTHOR_MATCH;
    if (authorOverlap(candidate.authors, signals.positiveAuthors)) {
      raw += AUTHOR_MATCH;
      signalWeights.author_match = AUTHOR_MATCH;
      reasons.push('author_match');
    }
  }

  if (signals.majorityLanguage && candidate.language) {
    maxPossible += LANGUAGE_MATCH;
    if (
      candidate.language.toLowerCase() === signals.majorityLanguage.toLowerCase()
    ) {
      raw += LANGUAGE_MATCH;
      signalWeights.language_match = LANGUAGE_MATCH;
      reasons.push('language_match');
    }
  }

  if (signals.highRatedCategories.length > 0 && candidate.categories.length > 0) {
    maxPossible += RATING_AFFINITY;
    if (categoryOverlap(candidate.categories, signals.highRatedCategories)) {
      raw += RATING_AFFINITY;
      signalWeights.rating_affinity = RATING_AFFINITY;
      reasons.push('rating_affinity');
    }
  }

  if (signals.lowRatedCategories.length > 0 && candidate.categories.length > 0) {
    if (categoryOverlap(candidate.categories, signals.lowRatedCategories)) {
      raw += NEGATIVE_RATING_PENALTY;
      signalWeights.negative_rating = NEGATIVE_RATING_PENALTY;
      reasons.push('negative_rating');
    }
  }

  const hasReadingRefs =
    signals.readingListMeta.length > 0 ||
    signals.completedMeta.some(
      (b) =>
        b.status === 'CURRENTLY_READING' || b.status === 'WANT_TO_READ',
    );
  if (hasReadingRefs) {
    maxPossible += READING_LIST_SIMILARITY;
    if (readingListSimilar(candidate, signals)) {
      raw += READING_LIST_SIMILARITY;
      signalWeights.reading_list = READING_LIST_SIMILARITY;
      reasons.push('reading_list');
    }
  }

  const popularityKnown =
    candidate.popularityScore !== undefined &&
    (candidate.popularityRatingCount ?? 0) >= MIN_RATINGS_FOR_POPULARITY;
  const syntheticPopularity = candidate.popularityScore !== undefined;

  if (popularityKnown || syntheticPopularity) {
    maxPossible += POPULARITY;
    const pop = clamp01(candidate.popularityScore ?? 0);
    const contribution = POPULARITY * pop;
    raw += contribution;
    if (contribution > 0) {
      signalWeights.popularity = contribution;
      reasons.push('popularity');
    }
  }

  if (
    context.trendingGenre &&
    categoryOverlapsGenres(candidate.categories, [context.trendingGenre])
  ) {
    signalWeights.trending = 0.05;
    if (!reasons.includes('trending')) {
      reasons.push('trending');
    }
  }

  if (context.seedBook) {
    if (authorOverlap(candidate.authors, context.seedBook.authors)) {
      if (!reasons.includes('author_match')) {
        reasons.push('author_match');
        raw += AUTHOR_MATCH * 0.5;
      }
    }
    if (categoryOverlap(candidate.categories, context.seedBook.categories)) {
      if (!reasons.includes('genre_affinity')) {
        reasons.push('genre_affinity');
        raw += GENRE_AFFINITY_MATCH * 0.5;
      }
    }
  }

  const normalized =
    maxPossible > 0 ? clamp01(raw / maxPossible) : clamp01(raw > 0 ? raw : 0);

  return {
    candidate,
    score: roundScore(normalized),
    reasons,
    signalWeights,
  };
}