import type { ActivityType } from '../generated/prisma/client.js';

/** Routing keys bound by the activity consumer. */
export const BOOK_ADDED_TO_LIBRARY_ROUTING_KEY = 'BookAddedToLibrary.v1' as const;
export const READING_STARTED_ROUTING_KEY = 'ReadingStarted.v1' as const;
export const READING_PROGRESS_UPDATED_ROUTING_KEY =
  'ReadingProgressUpdated.v1' as const;
export const BOOK_COMPLETED_ROUTING_KEY = 'BookCompleted.v1' as const;
export const REVIEW_PUBLISHED_ROUTING_KEY = 'ReviewPublished.v1' as const;
export const REVIEW_UNPUBLISHED_ROUTING_KEY = 'ReviewUnpublished.v1' as const;

export const ACTIVITY_CONSUMER_ROUTING_KEYS = [
  BOOK_ADDED_TO_LIBRARY_ROUTING_KEY,
  READING_STARTED_ROUTING_KEY,
  READING_PROGRESS_UPDATED_ROUTING_KEY,
  BOOK_COMPLETED_ROUTING_KEY,
  REVIEW_PUBLISHED_ROUTING_KEY,
  REVIEW_UNPUBLISHED_ROUTING_KEY,
] as const;

export type ActivityConsumerRoutingKey =
  (typeof ACTIVITY_CONSUMER_ROUTING_KEYS)[number];

/** Shared outbox-style envelope fields from reading/review producers. */
export interface LibrisDomainEventPayload {
  readonly eventId: string;
  readonly eventType: string;
  readonly eventVersion: number;
  readonly occurredAt: string;
  readonly producer: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly userId: string;
  readonly bookId: string;
  readonly libraryEntryId?: string;
  readonly status?: string;
  readonly currentPage?: number;
  readonly totalPagesSnapshot?: number;
  readonly reviewId?: string;
  readonly rating?: number;
  readonly hasWrittenReview?: boolean;
}

export const ROUTING_KEY_TO_ACTIVITY_TYPE: Record<
  Exclude<ActivityConsumerRoutingKey, typeof REVIEW_UNPUBLISHED_ROUTING_KEY>,
  ActivityType
> = {
  [BOOK_ADDED_TO_LIBRARY_ROUTING_KEY]: 'BOOK_ADDED_TO_LIBRARY',
  [READING_STARTED_ROUTING_KEY]: 'READING_STARTED',
  [READING_PROGRESS_UPDATED_ROUTING_KEY]: 'READING_PROGRESS_UPDATED',
  [BOOK_COMPLETED_ROUTING_KEY]: 'BOOK_COMPLETED',
  [REVIEW_PUBLISHED_ROUTING_KEY]: 'REVIEW_PUBLISHED',
};

export type ActivityMetadata = Record<
  string,
  string | number | boolean | null
>;

/** Whitelist small, display-safe metadata from event payloads. */
export function buildActivityMetadata(
  payload: LibrisDomainEventPayload,
  activityType: ActivityType,
): ActivityMetadata {
  const meta: ActivityMetadata = {};

  if (typeof payload.status === 'string') {
    meta.status = payload.status;
  }
  if (typeof payload.currentPage === 'number') {
    meta.currentPage = payload.currentPage;
  }
  if (typeof payload.totalPagesSnapshot === 'number') {
    meta.totalPagesSnapshot = payload.totalPagesSnapshot;
  }
  if (typeof payload.rating === 'number') {
    meta.rating = payload.rating;
  }
  if (typeof payload.hasWrittenReview === 'boolean') {
    meta.hasWrittenReview = payload.hasWrittenReview;
  }

  if (activityType === 'REVIEW_PUBLISHED' && payload.hasWrittenReview !== true) {
    meta.hasWrittenReview = false;
  }

  return meta;
}