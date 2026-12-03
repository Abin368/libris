/** Routing keys bound by the notification consumer. */
export const USER_FOLLOWED_ROUTING_KEY = 'UserFollowed.v1' as const;
export const USER_UNFOLLOWED_ROUTING_KEY = 'UserUnfollowed.v1' as const;
export const READING_STARTED_ROUTING_KEY = 'ReadingStarted.v1' as const;
export const BOOK_COMPLETED_ROUTING_KEY = 'BookCompleted.v1' as const;
export const REVIEW_PUBLISHED_ROUTING_KEY = 'ReviewPublished.v1' as const;

export const NOTIFICATION_CONSUMER_ROUTING_KEYS = [
  USER_FOLLOWED_ROUTING_KEY,
  USER_UNFOLLOWED_ROUTING_KEY,
  READING_STARTED_ROUTING_KEY,
  BOOK_COMPLETED_ROUTING_KEY,
  REVIEW_PUBLISHED_ROUTING_KEY,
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
