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
  /** Google Books community average when supplied by the provider. */
  averageRating?: number | null;
  /** Google Books ratings count when supplied by the provider. */
  ratingsCount?: number | null;
}

export interface StoredBook extends ProviderBook {
  id: string;
  provider: 'GOOGLE_BOOKS';
  /** Raw provider cover column when returned by catalog. */
  providerCoverImageUrl?: string | null;
  /** Admin override URL when present. */
  coverOverrideUrl?: string | null;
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

export type UserRole = 'USER' | 'ADMIN';

export interface AuthMeResponse {
  id: string;
  role: UserRole;
}

export interface AdminAccount {
  id: string;
  email: string;
  role: 'ADMIN';
}

export interface CreateAdminInput {
  email: string;
  temporaryPassword: string;
}

export interface AccessTokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  /** Same shape as /auth/me — present so login/refresh skip an extra hop. */
  user: AuthMeResponse;
}

export interface ProfileResponse {
  id: string;
  librisId: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  preferredGenres: string[];
  createdAt: string;
  updatedAt: string;
}

/** Fields other users may see (GET /api/users/:userId). */
export interface PublicProfileResponse {
  id: string;
  librisId: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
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

export type {
  CoverIssueReport,
  CoverIssueStatus,
  CoverIssueType,
  CoverReportsListResponse,
  CoverReportBookSummary,
  CreateCoverIssueReportInput,
  ListCoverReportsParams,
  ReviewCoverReportInput,
  SetCoverOverrideInput,
} from '@/lib/cover-reports';
