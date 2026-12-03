import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import {
  LIBRARY_ENTRY_AGGREGATE_TYPE,
  READING_SERVICE_PRODUCER,
} from './book-added-to-library.event.js';

export const READING_STARTED_EVENT_TYPE = 'ReadingStarted.v1' as const;
export const READING_STARTED_EVENT_VERSION = 1 as const;

export type ReadingStartedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof READING_STARTED_EVENT_TYPE;
  readonly eventVersion: typeof READING_STARTED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof READING_SERVICE_PRODUCER;
  readonly aggregateType: typeof LIBRARY_ENTRY_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly bookId: string;
  readonly libraryEntryId: string;
};

export interface ReadingStartedEventInput {
  readonly userId: string;
  readonly bookId: string;
  readonly libraryEntryId: string;
}

export interface BuildReadingStartedPayloadInput extends ReadingStartedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildReadingStartedPayload(
  input: BuildReadingStartedPayloadInput,
): ReadingStartedV1Payload {
  return {
    eventId: input.eventId,
    eventType: READING_STARTED_EVENT_TYPE,
    eventVersion: READING_STARTED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: READING_SERVICE_PRODUCER,
    aggregateType: LIBRARY_ENTRY_AGGREGATE_TYPE,
    aggregateId: input.libraryEntryId,
    userId: input.userId,
    bookId: input.bookId,
    libraryEntryId: input.libraryEntryId,
  };
}

export function toReadingStartedOutboxEvent(
  input: ReadingStartedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: LIBRARY_ENTRY_AGGREGATE_TYPE,
    aggregateId: input.libraryEntryId,
    eventType: READING_STARTED_EVENT_TYPE,
    eventVersion: READING_STARTED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildReadingStartedPayload({ ...input, eventId, occurredAt }),
  };
}