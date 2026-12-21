/** Routing keys bound by the notification consumer. */
export const USER_FOLLOWED_ROUTING_KEY = 'UserFollowed.v1' as const;
export const USER_UNFOLLOWED_ROUTING_KEY = 'UserUnfollowed.v1' as const;
export const READING_STARTED_ROUTING_KEY = 'ReadingStarted.v1' as const;
export const BOOK_COMPLETED_ROUTING_KEY = 'BookCompleted.v1' as const;
export const REVIEW_PUBLISHED_ROUTING_KEY = 'ReviewPublished.v1' as const;
export const COVER_ISSUE_REPORTED_ROUTING_KEY = 'CoverIssueReported.v1' as const;
export const FRIEND_REQUEST_SENT_ROUTING_KEY = 'FriendRequestSent.v1' as const;
export const FRIEND_REQUEST_ACCEPTED_ROUTING_KEY =
  'FriendRequestAccepted.v1' as const;
export const ACTIVITY_LIKED_ROUTING_KEY = 'ActivityLiked.v1' as const;
export const ACTIVITY_COMMENTED_ROUTING_KEY = 'ActivityCommented.v1' as const;

/** Expected CoverIssueReported payload version from Book Catalog. */
export const COVER_ISSUE_REPORTED_EVENT_VERSION = 1 as const;

/** Must stay aligned with Book Catalog `CoverIssueType`. */
export const COVER_ISSUE_TYPES = [
  'MISSING',
  'INCORRECT',
  'WRONG_EDITION',
  'OTHER',
] as const;

export type CoverIssueType = (typeof COVER_ISSUE_TYPES)[number];

export const NOTIFICATION_CONSUMER_ROUTING_KEYS = [
  USER_FOLLOWED_ROUTING_KEY,
  USER_UNFOLLOWED_ROUTING_KEY,
  READING_STARTED_ROUTING_KEY,
  BOOK_COMPLETED_ROUTING_KEY,
  REVIEW_PUBLISHED_ROUTING_KEY,
  COVER_ISSUE_REPORTED_ROUTING_KEY,
  FRIEND_REQUEST_SENT_ROUTING_KEY,
  FRIEND_REQUEST_ACCEPTED_ROUTING_KEY,
  ACTIVITY_LIKED_ROUTING_KEY,
  ACTIVITY_COMMENTED_ROUTING_KEY,
] as const;

export type NotificationConsumerRoutingKey =
  (typeof NOTIFICATION_CONSUMER_ROUTING_KEYS)[number];

/** Shared outbox-style envelope fields from Libris producers. */
export interface LibrisDomainEventPayload {
  readonly eventId: string;
  readonly eventType: string;
  readonly eventVersion: number;
  readonly occurredAt: string;
  readonly producer: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly userId: string;
  readonly bookId?: string;
  readonly libraryEntryId?: string;
  readonly reviewId?: string;
  readonly rating?: number;
  readonly hasWrittenReview?: boolean;
  /** Follow events: the user being followed / unfollowed. */
  readonly followingId?: string;
  /** Follow events: the user who followed / unfollowed. */
  readonly followerId?: string;
  /** Friend request events. */
  readonly requestId?: string;
  readonly requesterId?: string;
  readonly recipientId?: string;
  readonly friendshipId?: string;
  /** CoverIssueReported.v1: cover-report row id. */
  readonly reportId?: string;
  /** CoverIssueReported.v1: MISSING | INCORRECT | WRONG_EDITION | OTHER. */
  readonly issueType?: string;
  /** CoverIssueReported.v1: book title snapshot (nullable). */
  readonly bookTitle?: string | null;
  /** ActivityLiked.v1 / ActivityCommented.v1. */
  readonly activityId?: string;
  readonly activityOwnerId?: string;
  readonly activityType?: string;
  readonly likeId?: string;
  readonly commentId?: string;
}

export class PermanentEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentEventError';
  }
}

export class TransientEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransientEventError';
  }
}
