import type { RecommendationSection } from '../../engine/types.js';

export interface RecommendationItemResponse {
  id: string;
  bookId: string | null;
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

export interface RecommendationListResponse {
  items: RecommendationItemResponse[];
  total: number;
  limit: number;
  offset: number;
  generatedAt: string;
  cacheHit: boolean;
  coldStart: boolean;
}