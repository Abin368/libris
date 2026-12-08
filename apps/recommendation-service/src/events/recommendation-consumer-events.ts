/** Routing keys bound by the recommendation-service RabbitMQ consumer. */
export const BOOK_COVER_UPDATED_ROUTING_KEY = 'BookCoverUpdated.v1' as const;

/** Payload `eventVersion` accepted for `BookCoverUpdated.v1`. */
export const BOOK_COVER_UPDATED_EVENT_VERSION = 1 as const;

export const RECOMMENDATION_CONSUMER_ROUTING_KEYS = [
  BOOK_COVER_UPDATED_ROUTING_KEY,
] as const;

export type RecommendationConsumerRoutingKey =
  (typeof RECOMMENDATION_CONSUMER_ROUTING_KEYS)[number];

/** `BookCoverUpdated.v1` payload from book-catalog-service outbox. */
export interface BookCoverUpdatedV1Payload {
  readonly eventId: string;
  readonly eventType: typeof BOOK_COVER_UPDATED_ROUTING_KEY;
  readonly eventVersion: typeof BOOK_COVER_UPDATED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly bookId: string;
  readonly providerVolumeId: string;
  readonly coverImageUrl: string | null;
  readonly coverOverrideUrl: string | null;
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