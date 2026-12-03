import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import {
  BOOK_REVIEW_AGGREGATE_TYPE,
  REVIEW_SERVICE_PRODUCER,
} from './review-published.event.js';

export const REVIEW_UNPUBLISHED_EVENT_TYPE = 'ReviewUnpublished.v1' as const;
export const REVIEW_UNPUBLISHED_EVENT_VERSION = 1 as const;

export type ReviewUnpublishedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof REVIEW_UNPUBLISHED_EVENT_TYPE;
  readonly eventVersion: typeof REVIEW_UNPUBLISHED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof REVIEW_SERVICE_PRODUCER;
  readonly aggregateType: typeof BOOK_REVIEW_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly bookId: string;
  readonly reviewId: string;
  readonly rating: number;
  readonly hasWrittenReview: false;
};

export interface ReviewUnpublishedEventInput {
  readonly userId: string;
  readonly bookId: string;
  readonly reviewId: string;
  readonly rating: number;
}

export interface BuildReviewUnpublishedPayloadInput extends ReviewUnpublishedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildReviewUnpublishedPayload(
  input: BuildReviewUnpublishedPayloadInput,
): ReviewUnpublishedV1Payload {
  return {
    eventId: input.eventId,
    eventType: REVIEW_UNPUBLISHED_EVENT_TYPE,
    eventVersion: REVIEW_UNPUBLISHED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: REVIEW_SERVICE_PRODUCER,
    aggregateType: BOOK_REVIEW_AGGREGATE_TYPE,
    aggregateId: input.reviewId,
    userId: input.userId,
    bookId: input.bookId,
    reviewId: input.reviewId,
    rating: input.rating,
    hasWrittenReview: false,
  };
}

export function toReviewUnpublishedOutboxEvent(
  input: ReviewUnpublishedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: BOOK_REVIEW_AGGREGATE_TYPE,
    aggregateId: input.reviewId,
    eventType: REVIEW_UNPUBLISHED_EVENT_TYPE,
    eventVersion: REVIEW_UNPUBLISHED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildReviewUnpublishedPayload({ ...input, eventId, occurredAt }),
  };
}