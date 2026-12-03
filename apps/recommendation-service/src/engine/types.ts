export type RecommendationSection =
  | 'personalized'
  | 'similar'
  | 'popular'
  | 'discover';

export type ExplanationCode =
  | 'genre_pref'
  | 'genre_affinity'
  | 'author_match'
  | 'language_match'
  | 'rating_affinity'
  | 'negative_rating'
  | 'reading_list'
  | 'popularity'
  | 'trending';

export interface CandidateBook {
  /** Stable sort/id: stored uuid, or provider volume id. */
  id: string;
  bookId: string | null;
  provider: 'google-books' | 'libris';
  providerVolumeId: string | null;
  title: string;
  authors: string[];
  categories: string[];
  coverImageUrl: string | null;
  language: string | null;
  /** 0–1 when known from snapshots; otherwise synthetic from discovery order. */
  popularityScore?: number;
  popularityRatingCount?: number;
}

export interface LibraryBookMeta {
  bookId: string;
  providerVolumeId: string | null;
  title: string;
  authors: string[];
  categories: string[];
  language: string | null;
  status: 'WANT_TO_READ' | 'CURRENTLY_READING' | 'READ';
}

export interface UserRating {
  bookId: string;
  rating: number;
  hasWrittenReview: boolean;
}

export interface UserSignals {
  preferredGenres: string[];
  affinityGenres: string[];
  positiveAuthors: string[];
  majorityLanguage: string | null;
  highRatedCategories: string[];
  lowRatedCategories: string[];
  readingListMeta: LibraryBookMeta[];
  completedMeta: LibraryBookMeta[];
  libraryBookIds: Set<string>;
  libraryVolumeIds: Set<string>;
  libraryTitleAuthorKeys: Set<string>;
}

export interface ScoreContext {
  section: RecommendationSection;
  /** Seed book metadata for similar recommendations. */
  seedBook?: LibraryBookMeta | null;
  /** Soft boost when section is discover/cold-start trending. */
  trendingGenre?: string | null;
}

export interface ScoredRecommendation {
  candidate: CandidateBook;
  score: number;
  reasons: ExplanationCode[];
  signalWeights: Partial<Record<ExplanationCode, number>>;
}

export interface RankOptions {
  limit: number;
  offset: number;
  excludeLibrary: boolean;
  excludeBookIds?: Set<string>;
  excludeVolumeIds?: Set<string>;
  genreFilter?: string | null;
}