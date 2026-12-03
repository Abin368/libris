export interface ProviderBook {
  providerVolumeId: string;
  title: string;
  authors: string[];
  description: string | null;
  publisher: string | null;
  publishedDate: string | null;
  pageCount: number | null;
  categories: string[];
  language: string | null;
  coverImageUrl: string | null;
  isbn10: string | null;
  isbn13: string | null;
}

export interface StoredBook extends ProviderBook {
  id: string;
  provider: 'GOOGLE_BOOKS';
  createdAt: string;
  updatedAt: string;
}

export interface BookSearchResponse {
  totalItems: number;
  books: ProviderBook[];
}

export interface DiscoverySection {
  id: string;
  title: string;
  status: 'ok' | 'unavailable';
  books: ProviderBook[];
}

export interface BookDiscoveryResponse {
  sections: DiscoverySection[];
}

export interface BookImportResponse {
  created: boolean;
  book: StoredBook;
}

export interface AccessTokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface AuthMeResponse {
  id: string;
}

export interface ProfileResponse {
  id: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  preferredGenres: string[];
  createdAt: string;
  updatedAt: string;
}

export type {
  CreateLibraryEntryInput,
  LibraryCountsResponse,
  LibraryEntry,
  LibraryListResponse,
  ListLibraryParams,
  ReadingStatus,
} from '@/lib/library';

export type {
  BookReview,
  BookReviewsResponse,
  CreateReviewInput,
  ListBookReviewsParams,
  RatingSummary,
  UpdateReviewInput,
} from '@/lib/reviews';

export type {
  ListRecommendationsParams,
  RecommendationItem,
  RecommendationListResponse,
  UpdateProfileInput,
} from '@/lib/recommendations';

export type {
  ActivityItem,
  ActivityType,
  FollowCounts,
  FollowListItem,
  ListSocialParams,
  MyFollowingResponse,
  PaginatedActivities,
  PaginatedFollowList,
  SocialActor,
  SocialBook,
} from '@/lib/social';

export type {
  ListNotificationsParams,
  NotificationItem,
  NotificationResourceType,
  NotificationType,
  PaginatedNotifications,
  UnreadCountResponse,
} from '@/lib/notifications';
