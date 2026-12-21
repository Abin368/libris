export type ActivityType =
  | 'BOOK_ADDED_TO_LIBRARY'
  | 'READING_STARTED'
  | 'READING_PROGRESS_UPDATED'
  | 'BOOK_COMPLETED'
  | 'REVIEW_PUBLISHED';

export interface SocialActor {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  librisId?: string | null;
}

/**
 * Null when engagement is disabled on the server, and for any viewer who is
 * not the activity owner or an accepted friend (likes and comments hidden).
 */
export interface ActivityEngagement {
  likeCount: number;
  commentCount: number;
  likedByViewer: boolean;
  canInteract: boolean;
}

export interface SocialBook {
  id: string;
  title: string;
  authors: string[];
  coverImageUrl: string | null;
}

export interface ActivityItem {
  id: string;
  activityType: ActivityType;
  occurredAt: string;
  actor: SocialActor;
  book: SocialBook | null;
  metadata: Record<string, string | number | boolean | null>;
  reviewId: string | null;
  libraryEntryId: string | null;
  engagement?: ActivityEngagement | null;
}

export interface PaginatedActivities {
  items: ActivityItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface CursorPageParams {
  limit?: number;
  cursor?: string;
}

export interface FriendFeedPage {
  items: ActivityItem[];
  nextCursor: string | null;
}

export interface LikeState {
  activityId: string;
  liked: boolean;
  likeCount: number;
}

export const COMMENT_MAX_LENGTH = 1000;

export interface ActivityComment {
  id: string;
  activityId: string;
  author: SocialActor;
  body: string;
  createdAt: string;
  editedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
}

export interface PaginatedComments {
  items: ActivityComment[];
  total: number;
  nextCursor: string | null;
}

export interface FollowListItem {
  userId: string;
  profile: SocialActor;
}

export interface PaginatedFollowList {
  items: FollowListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface MyFollowingResponse {
  following: SocialActor[];
}

export interface FollowCounts {
  followers: number;
  following: number;
}

export interface ListSocialParams {
  limit?: number;
  offset?: number;
}

export const NEUTRAL_ACTOR_LABEL = 'Libris reader';

export function displayActorName(
  displayName: string | null | undefined,
): string {
  const trimmed = displayName?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : NEUTRAL_ACTOR_LABEL;
}

export function actorInitials(displayName: string | null | undefined): string {
  const name = displayActorName(displayName);
  if (name === NEUTRAL_ACTOR_LABEL) {
    return 'LR';
  }
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function formatActivityDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatBookAuthors(authors: string[]): string {
  if (authors.length === 0) {
    return 'Unknown author';
  }
  return authors.join(', ');
}

function metadataNumber(
  metadata: ActivityItem['metadata'],
  key: string,
): number | null {
  const value = metadata[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function metadataString(
  metadata: ActivityItem['metadata'],
  key: string,
): string | null {
  const value = metadata[key];
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

/** Short verb phrase for the activity (without actor or book names). */
export function activityActionLabel(activityType: ActivityType): string {
  switch (activityType) {
    case 'BOOK_ADDED_TO_LIBRARY':
      return 'added a book to their library';
    case 'READING_STARTED':
      return 'started reading';
    case 'READING_PROGRESS_UPDATED':
      return 'updated reading progress';
    case 'BOOK_COMPLETED':
      return 'finished reading';
    case 'REVIEW_PUBLISHED':
      return 'published a review';
    default:
      return 'had library activity';
  }
}

/** Optional secondary line derived from metadata. */
export function activityMetadataLine(item: ActivityItem): string | null {
  const { activityType, metadata } = item;

  if (activityType === 'READING_PROGRESS_UPDATED') {
    const current = metadataNumber(metadata, 'currentPage');
    const total = metadataNumber(metadata, 'totalPagesSnapshot');
    if (current !== null && total !== null && total > 0) {
      const percent = Math.min(100, Math.round((current / total) * 100));
      return `Page ${current} of ${total} (${percent}%)`;
    }
    if (current !== null) {
      return `Page ${current}`;
    }
  }

  if (activityType === 'BOOK_ADDED_TO_LIBRARY') {
    const status = metadataString(metadata, 'status');
    if (status) {
      return `Shelf: ${status.replaceAll('_', ' ').toLowerCase()}`;
    }
  }

  if (activityType === 'REVIEW_PUBLISHED') {
    const rating = metadataNumber(metadata, 'rating');
    if (rating !== null) {
      return `${rating} out of 5 stars`;
    }
  }

  return null;
}

export interface ActivityProgress {
  currentPage: number;
  totalPages: number | null;
  percent: number | null;
}

export function activityProgress(item: ActivityItem): ActivityProgress | null {
  if (item.activityType !== 'READING_PROGRESS_UPDATED') {
    return null;
  }
  const currentPage = metadataNumber(item.metadata, 'currentPage');
  if (currentPage === null) {
    return null;
  }
  const total = metadataNumber(item.metadata, 'totalPagesSnapshot');
  const totalPages = total !== null && total > 0 ? total : null;
  const percent =
    totalPages !== null
      ? Math.min(100, Math.round((currentPage / totalPages) * 100))
      : null;
  return { currentPage, totalPages, percent };
}

export function formatLikeCount(count: number): string {
  return count === 1 ? '1 like' : `${count} likes`;
}

export function formatCommentCount(count: number): string {
  return count === 1 ? '1 comment' : `${count} comments`;
}

const ACTIVITY_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Activity id from a route segment, or `null` when it is missing, not valid
 * percent-encoding, or not a UUID. Never throws.
 */
export function parseActivityIdParam(
  raw: string | string[] | undefined,
): string | null {
  if (typeof raw !== 'string' || raw.length === 0) {
    return null;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  return ACTIVITY_ID_PATTERN.test(decoded) ? decoded : null;
}

/** User-facing message for a failed like or comment request. */
export function engagementErrorMessage(status: number | undefined): string {
  switch (status) {
    case 400:
      return 'Comments must be between 1 and 1000 characters.';
    case 403:
      return 'You do not have permission to do that.';
    case 404:
      return 'This activity is no longer available.';
    case 429:
      return 'You are doing that too often. Try again shortly.';
    case 503:
      return 'Likes and comments are not available yet.';
    default:
      return 'Something went wrong. Try again.';
  }
}

export function describeActivity(item: ActivityItem): string {
  const actor = displayActorName(item.actor.displayName);
  const action = activityActionLabel(item.activityType);
  const bookTitle = item.book?.title?.trim();
  if (bookTitle) {
    return `${actor} ${action} — ${bookTitle}`;
  }
  return `${actor} ${action}`;
}