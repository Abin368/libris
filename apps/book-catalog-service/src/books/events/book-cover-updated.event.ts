import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import { BOOK_CATALOG_SERVICE_PRODUCER } from './cover-issue-reported.event.js';

export const BOOK_COVER_UPDATED_EVENT_TYPE = 'BookCoverUpdated.v1' as const;
export const BOOK_COVER_UPDATED_EVENT_VERSION = 1 as const;
export const BOOK_AGGREGATE_TYPE = 'Book' as const;

export type BookCoverUpdatedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof BOOK_COVER_UPDATED_EVENT_TYPE;
  readonly eventVersion: typeof BOOK_COVER_UPDATED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof BOOK_CATALOG_SERVICE_PRODUCER;
  readonly aggregateType: typeof BOOK_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly bookId: string;
  readonly providerVolumeId: string;
  readonly coverImageUrl: string | null;
  readonly coverOverrideUrl: string | null;
};

export interface BookCoverUpdatedEventInput {
  readonly bookId: string;
  readonly providerVolumeId: string;
  readonly coverImageUrl: string | null;
  readonly coverOverrideUrl: string | null;
}

export interface BuildBookCoverUpdatedPayloadInput
  extends BookCoverUpdatedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildBookCoverUpdatedPayload(
  input: BuildBookCoverUpdatedPayloadInput,
): BookCoverUpdatedV1Payload {
  return {
    eventId: input.eventId,
    eventType: BOOK_COVER_UPDATED_EVENT_TYPE,
    eventVersion: BOOK_COVER_UPDATED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: BOOK_CATALOG_SERVICE_PRODUCER,
    aggregateType: BOOK_AGGREGATE_TYPE,
    aggregateId: input.bookId,
    bookId: input.bookId,
    providerVolumeId: input.providerVolumeId,
    coverImageUrl: input.coverImageUrl,
    coverOverrideUrl: input.coverOverrideUrl,
  };
}

export function toBookCoverUpdatedOutboxEvent(
  input: BookCoverUpdatedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: BOOK_AGGREGATE_TYPE,
    aggregateId: input.bookId,
    eventType: BOOK_COVER_UPDATED_EVENT_TYPE,
    eventVersion: BOOK_COVER_UPDATED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildBookCoverUpdatedPayload({ ...input, eventId, occurredAt }),
  };
}