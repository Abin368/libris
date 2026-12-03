import { ReadingStatus } from '../../generated/prisma/client.js';
import {
  BOOK_ADDED_TO_LIBRARY_EVENT_TYPE,
  buildBookAddedToLibraryPayload,
  toBookAddedToLibraryOutboxEvent,
} from './book-added-to-library.event.js';
import {
  BOOK_COMPLETED_EVENT_TYPE,
  toBookCompletedOutboxEvent,
} from './book-completed.event.js';
import {
  READING_PROGRESS_UPDATED_EVENT_TYPE,
  buildReadingProgressUpdatedPayload,
  toReadingProgressUpdatedOutboxEvent,
} from './reading-progress-updated.event.js';
import {
  READING_STARTED_EVENT_TYPE,
  toReadingStartedOutboxEvent,
} from './reading-started.event.js';

const EVENT_ID = '0192f5a0-1111-7000-8000-000000000099';
const USER_ID = 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa';
const BOOK_ID = '11111111-1111-7111-8111-111111111111';
const ENTRY_ID = '22222222-2222-7222-8222-222222222222';
const OCCURRED_AT = new Date('2026-11-30T10:15:00.050Z');

describe('Reading Service library event contracts', () => {
  it('BookAddedToLibrary.v1 exposes only safe library metadata', () => {
    const payload = buildBookAddedToLibraryPayload({
      eventId: EVENT_ID,
      occurredAt: OCCURRED_AT,
      userId: USER_ID,
      bookId: BOOK_ID,
      libraryEntryId: ENTRY_ID,
      status: ReadingStatus.WANT_TO_READ,
    });

    expect(payload.eventType).toBe(BOOK_ADDED_TO_LIBRARY_EVENT_TYPE);
    expect(payload.aggregateId).toBe(ENTRY_ID);
    expect(JSON.stringify(payload)).not.toContain('secret');
  });

  it('ReadingStarted.v1 descriptor uses the library entry aggregate', () => {
    const descriptor = toReadingStartedOutboxEvent({
      userId: USER_ID,
      bookId: BOOK_ID,
      libraryEntryId: ENTRY_ID,
    });
    expect(descriptor.eventType).toBe(READING_STARTED_EVENT_TYPE);
    expect(descriptor.buildPayload({ eventId: EVENT_ID, occurredAt: OCCURRED_AT }).libraryEntryId).toBe(
      ENTRY_ID,
    );
  });

  it('ReadingProgressUpdated.v1 includes page fields only', () => {
    const payload = buildReadingProgressUpdatedPayload({
      eventId: EVENT_ID,
      occurredAt: OCCURRED_AT,
      userId: USER_ID,
      bookId: BOOK_ID,
      libraryEntryId: ENTRY_ID,
      currentPage: 42,
      totalPagesSnapshot: 300,
    });

    expect(payload.eventType).toBe(READING_PROGRESS_UPDATED_EVENT_TYPE);
    expect(payload.currentPage).toBe(42);
    expect(payload.totalPagesSnapshot).toBe(300);
    expect(toReadingProgressUpdatedOutboxEvent).toBeDefined();
  });

  it('BookCompleted.v1 descriptor binds to the outbox row id', () => {
    const descriptor = toBookCompletedOutboxEvent({
      userId: USER_ID,
      bookId: BOOK_ID,
      libraryEntryId: ENTRY_ID,
    });
    expect(descriptor.eventType).toBe(BOOK_COMPLETED_EVENT_TYPE);
    expect(
      descriptor.buildPayload({ eventId: EVENT_ID, occurredAt: OCCURRED_AT }).eventId,
    ).toBe(EVENT_ID);
    expect(toBookAddedToLibraryOutboxEvent).toBeDefined();
  });
});