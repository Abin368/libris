import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import {
  LIBRARY_ENTRY_AGGREGATE_TYPE,
  READING_SERVICE_PRODUCER,
} from './book-added-to-library.event.js';

export const BOOK_COMPLETED_EVENT_TYPE = 'BookCompleted.v1' as const;
export const BOOK_COMPLETED_EVENT_VERSION = 1 as const;

export type BookCompletedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof BOOK_COMPLETED_EVENT_TYPE;
  readonly eventVersion: typeof BOOK_COMPLETED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof READING_SERVICE_PRODUCER;
  readonly aggregateType: typeof LIBRARY_ENTRY_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly bookId: string;
  readonly libraryEntryId: string;
};

export interface BookCompletedEventInput {
  readonly userId: string;
  readonly bookId: string;
  readonly libraryEntryId: string;
}

export interface BuildBookCompletedPayloadInput extends BookCompletedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildBookCompletedPayload(
  input: BuildBookCompletedPayloadInput,
): BookCompletedV1Payload {
  return {
    eventId: input.eventId,
    eventType: BOOK_COMPLETED_EVENT_TYPE,
    eventVersion: BOOK_COMPLETED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: READING_SERVICE_PRODUCER,
    aggregateType: LIBRARY_ENTRY_AGGREGATE_TYPE,
    aggregateId: input.libraryEntryId,
    userId: input.userId,
    bookId: input.bookId,
    libraryEntryId: input.libraryEntryId,
  };
}

export function toBookCompletedOutboxEvent(
  input: BookCompletedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: LIBRARY_ENTRY_AGGREGATE_TYPE,
    aggregateId: input.libraryEntryId,
    eventType: BOOK_COMPLETED_EVENT_TYPE,
    eventVersion: BOOK_COMPLETED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildBookCompletedPayload({ ...input, eventId, occurredAt }),
  };
}