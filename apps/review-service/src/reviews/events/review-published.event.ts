import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';

export const REVIEW_PUBLISHED_EVENT_TYPE = 'ReviewPublished.v1' as const;
export const REVIEW_PUBLISHED_EVENT_VERSION = 1 as const;
export const REVIEW_SERVICE_PRODUCER = 'review-service' as const;
export const BOOK_REVIEW_AGGREGATE_TYPE = 'BookReview' as const;

export type ReviewPublishedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof REVIEW_PUBLISHED_EVENT_TYPE;
  readonly eventVersion: typeof REVIEW_PUBLISHED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof REVIEW_SERVICE_PRODUCER;
  readonly aggregateType: typeof BOOK_REVIEW_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly bookId: string;
  readonly reviewId: string;
  readonly rating: number;
  readonly hasWrittenReview: true;
};

export interface ReviewPublishedEventInput {
  readonly userId: string;
  readonly bookId: string;
  readonly reviewId: string;
  readonly rating: number;
}

export interface BuildReviewPublishedPayloadInput extends ReviewPublishedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildReviewPublishedPayload(
  input: BuildReviewPublishedPayloadInput,
): ReviewPublishedV1Payload {
  return {
    eventId: input.eventId,
    eventType: REVIEW_PUBLISHED_EVENT_TYPE,
    eventVersion: REVIEW_PUBLISHED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: REVIEW_SERVICE_PRODUCER,
    aggregateType: BOOK_REVIEW_AGGREGATE_TYPE,
    aggregateId: input.reviewId,
    userId: input.userId,
    bookId: input.bookId,
    reviewId: input.reviewId,
    rating: input.rating,
    hasWrittenReview: true,
  };
}

export function toReviewPublishedOutboxEvent(
  input: ReviewPublishedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: BOOK_REVIEW_AGGREGATE_TYPE,
    aggregateId: input.reviewId,
    eventType: REVIEW_PUBLISHED_EVENT_TYPE,
    eventVersion: REVIEW_PUBLISHED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildReviewPublishedPayload({ ...input, eventId, occurredAt }),
  };
}