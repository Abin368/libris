import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import {
  LIBRARY_ENTRY_AGGREGATE_TYPE,
  READING_SERVICE_PRODUCER,
} from './book-added-to-library.event.js';

export const READING_PROGRESS_UPDATED_EVENT_TYPE =
  'ReadingProgressUpdated.v1' as const;
export const READING_PROGRESS_UPDATED_EVENT_VERSION = 1 as const;

export type ReadingProgressUpdatedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof READING_PROGRESS_UPDATED_EVENT_TYPE;
  readonly eventVersion: typeof READING_PROGRESS_UPDATED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof READING_SERVICE_PRODUCER;
  readonly aggregateType: typeof LIBRARY_ENTRY_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly bookId: string;
  readonly libraryEntryId: string;
  readonly currentPage: number;
  readonly totalPagesSnapshot: number | null;
};

export interface ReadingProgressUpdatedEventInput {
  readonly userId: string;
  readonly bookId: string;
  readonly libraryEntryId: string;
  readonly currentPage: number;
  readonly totalPagesSnapshot: number | null;
}

export interface BuildReadingProgressUpdatedPayloadInput extends ReadingProgressUpdatedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildReadingProgressUpdatedPayload(
  input: BuildReadingProgressUpdatedPayloadInput,
): ReadingProgressUpdatedV1Payload {
  return {
    eventId: input.eventId,
    eventType: READING_PROGRESS_UPDATED_EVENT_TYPE,
    eventVersion: READING_PROGRESS_UPDATED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: READING_SERVICE_PRODUCER,
    aggregateType: LIBRARY_ENTRY_AGGREGATE_TYPE,
    aggregateId: input.libraryEntryId,
    userId: input.userId,
    bookId: input.bookId,
    libraryEntryId: input.libraryEntryId,
    currentPage: input.currentPage,
    totalPagesSnapshot: input.totalPagesSnapshot,
  };
}

export function toReadingProgressUpdatedOutboxEvent(
  input: ReadingProgressUpdatedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: LIBRARY_ENTRY_AGGREGATE_TYPE,
    aggregateId: input.libraryEntryId,
    eventType: READING_PROGRESS_UPDATED_EVENT_TYPE,
    eventVersion: READING_PROGRESS_UPDATED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildReadingProgressUpdatedPayload({ ...input, eventId, occurredAt }),
  };
}