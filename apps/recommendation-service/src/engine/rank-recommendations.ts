import { categoryOverlapsGenres } from './genres.js';
import { explainRecommendation } from './explanations.js';
import { scoreBook } from './score-book.js';
import type {
  CandidateBook,
  RankOptions,
  RecommendationSection,
  ScoredRecommendation,
  ScoreContext,
  UserSignals,
} from './types.js';

export interface RankedItem {
  bookId: string | null;
  id: string;
  provider: 'google-books' | 'libris';
  providerVolumeId: string | null;
  title: string;
  authors: string[];
  categories: string[];
  coverImageUrl: string | null;
  language: string | null;
  score: number;
  explanation: string;
  reasons: string[];
  section: RecommendationSection;
}

function titleAuthorKey(title: string, authors: readonly string[]): string {
  const a = authors.map((x) => x.trim().toLowerCase()).sort().join('|');
  return `${title.trim().toLowerCase()}::${a}`;
}

function shouldExclude(
  candidate: CandidateBook,
  signals: UserSignals,
  options: RankOptions,
): boolean {
  if (options.excludeBookIds?.has(candidate.bookId ?? candidate.id)) {
    return true;
  }
  if (
    candidate.providerVolumeId &&
    options.excludeVolumeIds?.has(candidate.providerVolumeId)
  ) {
    return true;
  }
  if (!options.excludeLibrary) {
    return false;
  }
  if (candidate.bookId && signals.libraryBookIds.has(candidate.bookId)) {
    return true;
  }
  if (
    candidate.providerVolumeId &&
    signals.libraryVolumeIds.has(candidate.providerVolumeId)
  ) {
    return true;
  }
  const key = titleAuthorKey(candidate.title, candidate.authors);
  if (signals.libraryTitleAuthorKeys.has(key)) {
    return true;
  }
  return false;
}

function passesGenreFilter(
  candidate: CandidateBook,
  genreFilter: string | null | undefined,
): boolean {
  if (!genreFilter) {
    return true;
  }
  return categoryOverlapsGenres(candidate.categories, [genreFilter]);
}

function dedupeKey(candidate: CandidateBook): string {
  if (candidate.providerVolumeId) {
    return `vol:${candidate.providerVolumeId}`;
  }
  if (candidate.bookId) {
    return `book:${candidate.bookId}`;
  }
  return `title:${titleAuthorKey(candidate.title, candidate.authors)}`;
}

export function rankRecommendations(
  candidates: readonly CandidateBook[],
  signals: UserSignals,
  context: ScoreContext,
  options: RankOptions,
): { items: RankedItem[]; total: number } {
  const seen = new Set<string>();
  const scored: ScoredRecommendation[] = [];

  for (const candidate of candidates) {
    if (!passesGenreFilter(candidate, options.genreFilter)) {
      continue;
    }
    if (shouldExclude(candidate, signals, options)) {
      continue;
    }
    const key = dedupeKey(candidate);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    scored.push(scoreBook(candidate, signals, context));
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    const idA = a.candidate.bookId ?? a.candidate.id;
    const idB = b.candidate.bookId ?? b.candidate.id;
    return idA.localeCompare(idB);
  });

  const total = scored.length;
  const page = scored.slice(options.offset, options.offset + options.limit);

  const items: RankedItem[] = page.map((entry) => ({
    id: entry.candidate.providerVolumeId ?? entry.candidate.bookId ?? entry.candidate.id,
    bookId: entry.candidate.bookId,
    provider: entry.candidate.provider,
    providerVolumeId: entry.candidate.providerVolumeId,
    title: entry.candidate.title,
    authors: entry.candidate.authors,
    categories: entry.candidate.categories,
    coverImageUrl: entry.candidate.coverImageUrl,
    language: entry.candidate.language,
    score: entry.score,
    explanation: explainRecommendation(entry, signals),
    reasons: entry.reasons,
    section: context.section,
  }));

  return { items, total };
}