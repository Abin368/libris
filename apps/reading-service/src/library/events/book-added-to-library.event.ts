import type { ReadingStatus } from '../../generated/prisma/client.js';
import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';

export const BOOK_ADDED_TO_LIBRARY_EVENT_TYPE = 'BookAddedToLibrary.v1' as const;
export const BOOK_ADDED_TO_LIBRARY_EVENT_VERSION = 1 as const;
export const READING_SERVICE_PRODUCER = 'reading-service' as const;
export const LIBRARY_ENTRY_AGGREGATE_TYPE = 'LibraryEntry' as const;

export type BookAddedToLibraryV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof BOOK_ADDED_TO_LIBRARY_EVENT_TYPE;
  readonly eventVersion: typeof BOOK_ADDED_TO_LIBRARY_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof READING_SERVICE_PRODUCER;
  readonly aggregateType: typeof LIBRARY_ENTRY_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly bookId: string;
  readonly libraryEntryId: string;
  readonly status: ReadingStatus;
};

export interface BookAddedToLibraryEventInput {
  readonly userId: string;
  readonly bookId: string;
  readonly libraryEntryId: string;
  readonly status: ReadingStatus;
}

export interface BuildBookAddedToLibraryPayloadInput extends BookAddedToLibraryEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildBookAddedToLibraryPayload(
  input: BuildBookAddedToLibraryPayloadInput,
): BookAddedToLibraryV1Payload {
  return {
    eventId: input.eventId,
    eventType: BOOK_ADDED_TO_LIBRARY_EVENT_TYPE,
    eventVersion: BOOK_ADDED_TO_LIBRARY_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: READING_SERVICE_PRODUCER,
    aggregateType: LIBRARY_ENTRY_AGGREGATE_TYPE,
    aggregateId: input.libraryEntryId,
    userId: input.userId,
    bookId: input.bookId,
    libraryEntryId: input.libraryEntryId,
    status: input.status,
  };
}

export function toBookAddedToLibraryOutboxEvent(
  input: BookAddedToLibraryEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: LIBRARY_ENTRY_AGGREGATE_TYPE,
    aggregateId: input.libraryEntryId,
    eventType: BOOK_ADDED_TO_LIBRARY_EVENT_TYPE,
    eventVersion: BOOK_ADDED_TO_LIBRARY_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildBookAddedToLibraryPayload({ ...input, eventId, occurredAt }),
  };
}