import type {
  AccessTokenResponse,
  AdminAccount,
  AuthMeResponse,
  BookDiscoveryResponse,
  BookImportResponse,
  BookReview,
  BookReviewsResponse,
  BookSearchResponse,
  CoverIssueReport,
  CoverReportsListResponse,
  CreateAdminInput,
  CreateCoverIssueReportInput,
  CreateLibraryEntryInput,
  CreateReviewInput,
  LibraryCountsResponse,
  LibraryEntry,
  LibraryListResponse,
  ListBookReviewsParams,
  ListCoverReportsParams,
  ListLibraryParams,
  ProfileResponse,
  PublicProfileResponse,
  ProviderBook,
  RatingSummary,
  ReadingStatus,
  ReviewCoverReportInput,
  SetCoverOverrideInput,
  StoredBook,
  UpdateReviewInput,
  FollowCounts,
  ListSocialParams,
  MyFollowingResponse,
  PaginatedActivities,
  PaginatedFollowList,
  ListNotificationsParams,
  ListRecommendationsParams,
  PaginatedNotifications,
  RecommendationListResponse,
  UnreadCountResponse,
  UpdateProfileInput,
  NotificationItem,
} from '@/lib/types';
import type {
  AcceptFriendRequestResponse,
  DiscoveryParams,
  PaginatedBlocks,
  PaginatedDiscovery,
  PaginatedFriendRequests,
  PaginatedFriends,
  SendFriendRequestInput,
  SendFriendRequestResponse,
} from '@/lib/friends';
import type {
  ActivityComment,
  ActivityItem,
  CursorPageParams,
  FriendFeedPage,
  LikeState,
  PaginatedComments,
} from '@/lib/social';

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, message: string, body: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

type TokenGetter = () => string | null;
type TokenSetter = (token: string | null) => void;

let getAccessToken: TokenGetter = () => null;
let setAccessToken: TokenSetter = () => undefined;
let refreshInFlight: Promise<string | null> | null = null;

export function bindAuthTokenAccessors(
  getter: TokenGetter,
  setter: TokenSetter,
): void {
  getAccessToken = getter;
  setAccessToken = setter;
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return null;
  }
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
      });
      if (!response.ok) {
        setAccessToken(null);
        return null;
      }
      const body = (await response.json()) as AccessTokenResponse;
      setAccessToken(body.accessToken);
      return body.accessToken;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  options: { retryOnUnauthorized?: boolean; auth?: boolean } = {},
): Promise<T> {
  const { retryOnUnauthorized = true, auth = true } = options;
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (auth) {
    const token = getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && auth && retryOnUnauthorized) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return apiFetch<T>(path, init, {
        retryOnUnauthorized: false,
        auth,
      });
    }
  }

  const body = await parseBody(response);
  if (!response.ok) {
    const message =
      typeof body === 'object' &&
      body !== null &&
      'message' in body &&
      typeof (body as { message: unknown }).message === 'string'
        ? (body as { message: string }).message
        : `Request failed (${response.status})`;
    throw new ApiError(response.status, message, body);
  }

  return body as T;
}

function paginationQueryString(params: ListSocialParams = {}): string {
  const search = new URLSearchParams();
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  if (params.offset !== undefined) {
    search.set('offset', String(params.offset));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

function cursorQueryString(params: CursorPageParams = {}): string {
  const search = new URLSearchParams();
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  if (params.cursor) {
    search.set('cursor', params.cursor);
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

function recommendationQueryString(
  params: ListRecommendationsParams = {},
): string {
  const search = new URLSearchParams();
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  if (params.offset !== undefined) {
    search.set('offset', String(params.offset));
  }
  if (params.genre) {
    search.set('genre', params.genre);
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

export const api = {
  startRegistration(email: string, password: string) {
    return apiFetch<{
      message: string;
      challengeId: string;
      expiresIn: number;
      resendAvailableIn: number;
    }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      { auth: false },
    );
  },

  resendRegistration(challengeId: string) {
    return apiFetch<{
      message: string;
      challengeId: string;
      expiresIn: number;
      resendAvailableIn: number;
    }>(
      '/api/auth/register/resend',
      {
        method: 'POST',
        body: JSON.stringify({ challengeId }),
      },
      { auth: false },
    );
  },

  async verifyRegistration(challengeId: string, otp: string) {
    const body = await apiFetch<AccessTokenResponse>(
      '/api/auth/register/verify',
      {
        method: 'POST',
        body: JSON.stringify({ challengeId, otp }),
      },
      { auth: false },
    );
    setAccessToken(body.accessToken);
    return body;
  },

  async login(email: string, password: string) {
    const body = await apiFetch<AccessTokenResponse>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      { auth: false },
    );
    setAccessToken(body.accessToken);
    return body;
  },

  requestPasswordReset(email: string) {
    return apiFetch<{
      message: string;
      challengeId: string;
      expiresIn: number;
      resendAvailableIn: number;
    }>(
      '/api/auth/password-reset/request',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      },
      { auth: false },
    );
  },

  resendPasswordReset(challengeId: string) {
    return apiFetch<{
      message: string;
      challengeId: string;
      expiresIn: number;
      resendAvailableIn: number;
    }>(
      '/api/auth/password-reset/resend',
      {
        method: 'POST',
        body: JSON.stringify({ challengeId }),
      },
      { auth: false },
    );
  },

  verifyPasswordReset(challengeId: string, otp: string) {
    return apiFetch<{ resetToken: string; expiresIn: number }>(
      '/api/auth/password-reset/verify',
      {
        method: 'POST',
        body: JSON.stringify({ challengeId, otp }),
      },
      { auth: false },
    );
  },

  completePasswordReset(
    resetToken: string,
    password: string,
    confirmPassword: string,
  ) {
    return apiFetch<{ message: string }>(
      '/api/auth/password-reset/complete',
      {
        method: 'POST',
        body: JSON.stringify({ resetToken, password, confirmPassword }),
      },
      { auth: false },
    );
  },

  async linkGoogleAccount(linkChallengeId: string, password: string) {
    const body = await apiFetch<AccessTokenResponse>(
      '/api/auth/oauth/google/link',
      {
        method: 'POST',
        body: JSON.stringify({ linkChallengeId, password }),
      },
      { auth: false },
    );
    setAccessToken(body.accessToken);
    return body;
  },

  async logout() {
    try {
      await apiFetch<null>('/api/auth/logout', { method: 'POST' }, { auth: false });
    } finally {
      setAccessToken(null);
    }
  },

  me() {
    return apiFetch<AuthMeResponse>('/api/auth/me');
  },

  listAdmins() {
    return apiFetch<AdminAccount[]>('/api/auth/admins');
  },

  createAdmin(input: CreateAdminInput) {
    return apiFetch<AdminAccount>('/api/auth/admins', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  profile() {
    return apiFetch<ProfileResponse>('/api/users/me');
  },

  getProfile() {
    return api.profile();
  },

  updateProfile(body: UpdateProfileInput) {
    return apiFetch<ProfileResponse>('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  discovery(
    genresOrOptions?:
      | string
      | {
          genres?: string;
          sessionSeed?: string;
          rotation?: number;
          excludeVolumeIds?: string[];
        },
  ) {
    const options =
      typeof genresOrOptions === 'string' || genresOrOptions === undefined
        ? { genres: genresOrOptions }
        : genresOrOptions;
    const params = new URLSearchParams();
    if (options.genres) {
      params.set('genres', options.genres);
    }
    if (options.sessionSeed) {
      params.set('sessionSeed', options.sessionSeed);
    }
    if (
      typeof options.rotation === 'number' &&
      Number.isFinite(options.rotation)
    ) {
      params.set('rotation', String(Math.max(0, Math.trunc(options.rotation))));
    }
    if (options.excludeVolumeIds && options.excludeVolumeIds.length > 0) {
      params.set('excludeVolumeIds', options.excludeVolumeIds.join(','));
    }
    const query = params.toString();
    return apiFetch<BookDiscoveryResponse>(
      `/api/books/discovery${query ? `?${query}` : ''}`,
    );
  },

  search(
    q: string,
    startIndex = 0,
    maxResults = 12,
    options?: { orderBy?: 'relevance' | 'newest' },
  ) {
    const params = new URLSearchParams({
      q,
      startIndex: String(startIndex),
      maxResults: String(maxResults),
    });
    if (options?.orderBy) {
      params.set('orderBy', options.orderBy);
    }
    return apiFetch<BookSearchResponse>(`/api/books/search?${params}`);
  },

  providerBook(volumeId: string) {
    return apiFetch<ProviderBook>(
      `/api/books/provider/google-books/${encodeURIComponent(volumeId)}`,
    );
  },

  storedBook(id: string) {
    return apiFetch<StoredBook>(`/api/books/${encodeURIComponent(id)}`);
  },

  importGoogleBook(volumeId: string) {
    return apiFetch<BookImportResponse>(
      `/api/books/import/google-books/${encodeURIComponent(volumeId)}`,
      { method: 'POST' },
    );
  },

  createCoverIssueReport(input: CreateCoverIssueReportInput) {
    return apiFetch<CoverIssueReport>('/api/books/cover-reports', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  listMyCoverReports() {
    return apiFetch<CoverIssueReport[]>('/api/books/cover-reports/me');
  },

  listAdminCoverReports(params: ListCoverReportsParams = {}) {
    const search = new URLSearchParams();
    if (params.status) {
      search.set('status', params.status);
    }
    if (params.issueType) {
      search.set('issueType', params.issueType);
    }
    if (params.q) {
      search.set('q', params.q);
    }
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      search.set('offset', String(params.offset));
    }
    const query = search.toString();
    return apiFetch<CoverReportsListResponse>(
      `/api/books/admin/cover-reports${query ? `?${query}` : ''}`,
    );
  },

  reviewCoverReport(id: string, input: ReviewCoverReportInput) {
    return apiFetch<CoverIssueReport>(
      `/api/books/admin/cover-reports/${encodeURIComponent(id)}/review`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },

  setCoverOverride(bookId: string, input: SetCoverOverrideInput) {
    return apiFetch<{ book: StoredBook }>(
      `/api/books/admin/books/${encodeURIComponent(bookId)}/cover-override`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      },
    );
  },

  listLibrary(params: ListLibraryParams = {}) {
    const search = new URLSearchParams();
    if (params.status) {
      search.set('status', params.status);
    }
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      search.set('offset', String(params.offset));
    }
    const query = search.toString();
    return apiFetch<LibraryListResponse>(
      `/api/library${query ? `?${query}` : ''}`,
    );
  },

  libraryCounts() {
    return apiFetch<LibraryCountsResponse>('/api/library/counts');
  },

  getLibraryEntry(id: string) {
    return apiFetch<LibraryEntry>(`/api/library/${encodeURIComponent(id)}`);
  },

  addToLibrary(input: CreateLibraryEntryInput) {
    return apiFetch<LibraryEntry>('/api/library', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateLibraryStatus(id: string, status: ReadingStatus) {
    return apiFetch<LibraryEntry>(
      `/api/library/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
    );
  },

  updateLibraryProgress(id: string, currentPage: number) {
    return apiFetch<LibraryEntry>(
      `/api/library/${encodeURIComponent(id)}/progress`,
      {
        method: 'PATCH',
        body: JSON.stringify({ currentPage }),
      },
    );
  },

  removeLibraryEntry(id: string) {
    return apiFetch<null>(`/api/library/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  /**
   * Import a Google Books volume into the catalog (idempotent) and then add
   * the resulting catalog UUID to the personal library.
   */
  async saveProviderBookToLibrary(volumeId: string) {
    const imported = await api.importGoogleBook(volumeId);
    try {
      const entry = await api.addToLibrary({ bookId: imported.book.id });
      return { imported, entry, alreadyInLibrary: false as const };
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        return {
          imported,
          entry: null,
          alreadyInLibrary: true as const,
        };
      }
      throw error;
    }
  },

  listBookReviews(bookId: string, params: ListBookReviewsParams = {}) {
    const search = new URLSearchParams();
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      search.set('offset', String(params.offset));
    }
    const query = search.toString();
    return apiFetch<BookReviewsResponse>(
      `/api/reviews/books/${encodeURIComponent(bookId)}${
        query ? `?${query}` : ''
      }`,
    );
  },

  bookReviewSummary(bookId: string) {
    return apiFetch<RatingSummary>(
      `/api/reviews/books/${encodeURIComponent(bookId)}/summary`,
    );
  },

  myReview(bookId?: string) {
    const query = bookId
      ? `?bookId=${encodeURIComponent(bookId)}`
      : '';
    return apiFetch<BookReview | null>(`/api/reviews/me${query}`);
  },

  createReview(input: CreateReviewInput) {
    return apiFetch<BookReview>('/api/reviews', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateReview(id: string, input: UpdateReviewInput) {
    return apiFetch<BookReview>(`/api/reviews/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteReview(id: string) {
    return apiFetch<null>(`/api/reviews/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getUserProfile(userId: string) {
    return apiFetch<PublicProfileResponse>(
      `/api/users/${encodeURIComponent(userId)}`,
    );
  },

  listFeed(params: ListSocialParams = {}) {
    const search = new URLSearchParams();
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      search.set('offset', String(params.offset));
    }
    const query = search.toString();
    return apiFetch<PaginatedActivities>(
      `/api/social/feed${query ? `?${query}` : ''}`,
    );
  },

  listUserActivities(userId: string, params: ListSocialParams = {}) {
    const search = new URLSearchParams();
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      search.set('offset', String(params.offset));
    }
    const query = search.toString();
    return apiFetch<PaginatedActivities>(
      `/api/social/users/${encodeURIComponent(userId)}/activities${
        query ? `?${query}` : ''
      }`,
    );
  },

  listFollowers(userId: string, params: ListSocialParams = {}) {
    const search = new URLSearchParams();
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      search.set('offset', String(params.offset));
    }
    const query = search.toString();
    return apiFetch<PaginatedFollowList>(
      `/api/social/followers/${encodeURIComponent(userId)}${
        query ? `?${query}` : ''
      }`,
    );
  },

  listFollowing(userId: string, params: ListSocialParams = {}) {
    const search = new URLSearchParams();
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      search.set('offset', String(params.offset));
    }
    const query = search.toString();
    return apiFetch<PaginatedFollowList>(
      `/api/social/following/${encodeURIComponent(userId)}${
        query ? `?${query}` : ''
      }`,
    );
  },

  listFriendFeed(params: CursorPageParams = {}) {
    return apiFetch<FriendFeedPage>(
      `/api/social/feed/friends${cursorQueryString(params)}`,
    );
  },

  getActivity(activityId: string) {
    return apiFetch<ActivityItem>(
      `/api/social/activities/${encodeURIComponent(activityId)}`,
    );
  },

  likeActivity(activityId: string) {
    return apiFetch<LikeState>(
      `/api/social/activities/${encodeURIComponent(activityId)}/like`,
      { method: 'POST' },
    );
  },

  unlikeActivity(activityId: string) {
    return apiFetch<LikeState>(
      `/api/social/activities/${encodeURIComponent(activityId)}/like`,
      { method: 'DELETE' },
    );
  },

  listActivityComments(activityId: string, params: CursorPageParams = {}) {
    return apiFetch<PaginatedComments>(
      `/api/social/activities/${encodeURIComponent(activityId)}/comments${cursorQueryString(params)}`,
    );
  },

  addActivityComment(activityId: string, body: string) {
    return apiFetch<ActivityComment>(
      `/api/social/activities/${encodeURIComponent(activityId)}/comments`,
      { method: 'POST', body: JSON.stringify({ body }) },
    );
  },

  editActivityComment(activityId: string, commentId: string, body: string) {
    return apiFetch<ActivityComment>(
      `/api/social/activities/${encodeURIComponent(activityId)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'PATCH', body: JSON.stringify({ body }) },
    );
  },

  deleteActivityComment(activityId: string, commentId: string) {
    return apiFetch<null>(
      `/api/social/activities/${encodeURIComponent(activityId)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' },
    );
  },

  myFollowing() {
    return apiFetch<MyFollowingResponse>('/api/social/follow/me');
  },

  myFollowCounts() {
    return apiFetch<FollowCounts>('/api/social/follow/me/counts');
  },

  followUser(userId: string) {
    return apiFetch<{ followingId: string }>(
      `/api/social/follow/${encodeURIComponent(userId)}`,
      { method: 'POST' },
    );
  },

  unfollowUser(userId: string) {
    return apiFetch<null>(
      `/api/social/follow/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );
  },

  searchReaders(params: DiscoveryParams) {
    const search = new URLSearchParams({ q: params.q });
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      search.set('offset', String(params.offset));
    }
    return apiFetch<PaginatedDiscovery>(
      `/api/social/discovery/profiles?${search}`,
    );
  },

  sendFriendRequest(input: SendFriendRequestInput) {
    return apiFetch<SendFriendRequestResponse>('/api/social/friend-requests', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  listIncomingFriendRequests(params: ListSocialParams = {}) {
    return apiFetch<PaginatedFriendRequests>(
      `/api/social/friend-requests/incoming${paginationQueryString(params)}`,
    );
  },

  listOutgoingFriendRequests(params: ListSocialParams = {}) {
    return apiFetch<PaginatedFriendRequests>(
      `/api/social/friend-requests/outgoing${paginationQueryString(params)}`,
    );
  },

  acceptFriendRequest(requestId: string) {
    return apiFetch<AcceptFriendRequestResponse>(
      `/api/social/friend-requests/${encodeURIComponent(requestId)}/accept`,
      { method: 'POST' },
    );
  },

  rejectFriendRequest(requestId: string) {
    return apiFetch<null>(
      `/api/social/friend-requests/${encodeURIComponent(requestId)}/reject`,
      { method: 'POST' },
    );
  },

  cancelFriendRequest(requestId: string) {
    return apiFetch<null>(
      `/api/social/friend-requests/${encodeURIComponent(requestId)}`,
      { method: 'DELETE' },
    );
  },

  listFriends(params: ListSocialParams = {}) {
    return apiFetch<PaginatedFriends>(
      `/api/social/friends${paginationQueryString(params)}`,
    );
  },

  unfriend(userId: string) {
    return apiFetch<null>(
      `/api/social/friends/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );
  },

  listBlocks(params: ListSocialParams = {}) {
    return apiFetch<PaginatedBlocks>(
      `/api/social/blocks${paginationQueryString(params)}`,
    );
  },

  blockUser(userId: string) {
    return apiFetch<{ blockedId: string }>(
      `/api/social/blocks/${encodeURIComponent(userId)}`,
      { method: 'POST' },
    );
  },

  unblockUser(userId: string) {
    return apiFetch<null>(
      `/api/social/blocks/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );
  },

  recommendationsForMe(params: ListRecommendationsParams = {}) {
    return apiFetch<RecommendationListResponse>(
      `/api/recommendations/for-me${recommendationQueryString(params)}`,
    );
  },

  recommendationsPopular(params: ListRecommendationsParams = {}) {
    return apiFetch<RecommendationListResponse>(
      `/api/recommendations/popular${recommendationQueryString(params)}`,
    );
  },

  recommendationsDiscover(params: ListRecommendationsParams = {}) {
    return apiFetch<RecommendationListResponse>(
      `/api/recommendations/discover${recommendationQueryString(params)}`,
    );
  },

  recommendationsSimilar(
    bookId: string,
    params: ListRecommendationsParams = {},
  ) {
    return apiFetch<RecommendationListResponse>(
      `/api/recommendations/similar/${encodeURIComponent(bookId)}${recommendationQueryString(params)}`,
    );
  },

  refreshRecommendations() {
    return apiFetch<RecommendationListResponse>(
      '/api/recommendations/refresh',
      { method: 'POST' },
    );
  },

  listNotifications(params: ListNotificationsParams = {}) {
    const search = new URLSearchParams();
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    if (params.offset !== undefined) {
      search.set('offset', String(params.offset));
    }
    if (params.unreadOnly === true) {
      search.set('unreadOnly', 'true');
    }
    const query = search.toString();
    return apiFetch<PaginatedNotifications>(
      `/api/notifications${query ? `?${query}` : ''}`,
    );
  },

  notificationsUnreadCount() {
    return apiFetch<UnreadCountResponse>('/api/notifications/unread-count');
  },

  markNotificationRead(id: string) {
    return apiFetch<NotificationItem>(
      `/api/notifications/${encodeURIComponent(id)}/read`,
      { method: 'PATCH' },
    );
  },

  markAllNotificationsRead() {
    return apiFetch<{ updated: number }>('/api/notifications/read-all', {
      method: 'PATCH',
    });
  },

  deleteNotification(id: string) {
    return apiFetch<null>(`/api/notifications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
};
