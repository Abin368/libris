import {
  REVIEW_PUBLISHED_EVENT_TYPE,
  buildReviewPublishedPayload,
  toReviewPublishedOutboxEvent,
} from './review-published.event.js';
import {
  REVIEW_UNPUBLISHED_EVENT_TYPE,
  buildReviewUnpublishedPayload,
  toReviewUnpublishedOutboxEvent,
} from './review-unpublished.event.js';

const EVENT_ID = '0192f5a0-1111-7000-8000-000000000099';
const USER_ID = 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa';
const BOOK_ID = '11111111-1111-7111-8111-111111111111';
const REVIEW_ID = '22222222-2222-7222-8222-222222222222';
const OCCURRED_AT = new Date('2026-11-30T10:15:00.050Z');

describe('Review Service event contracts', () => {
  it('ReviewPublished.v1 omits review text from the payload', () => {
    const payload = buildReviewPublishedPayload({
      eventId: EVENT_ID,
      occurredAt: OCCURRED_AT,
      userId: USER_ID,
      bookId: BOOK_ID,
      reviewId: REVIEW_ID,
      rating: 5,
    });

    expect(payload.eventType).toBe(REVIEW_PUBLISHED_EVENT_TYPE);
    expect(payload.hasWrittenReview).toBe(true);
    expect(Object.keys(payload)).not.toContain('reviewText');
    expect(JSON.stringify(payload)).not.toContain('An excellent');
  });

  it('ReviewUnpublished.v1 marks hasWrittenReview false', () => {
    const payload = buildReviewUnpublishedPayload({
      eventId: EVENT_ID,
      occurredAt: OCCURRED_AT,
      userId: USER_ID,
      bookId: BOOK_ID,
      reviewId: REVIEW_ID,
      rating: 4,
    });

    expect(payload.eventType).toBe(REVIEW_UNPUBLISHED_EVENT_TYPE);
    expect(payload.hasWrittenReview).toBe(false);
  });

  it('outbox descriptors use BookReview aggregate id', () => {
    const published = toReviewPublishedOutboxEvent({
      userId: USER_ID,
      bookId: BOOK_ID,
      reviewId: REVIEW_ID,
      rating: 5,
    });
    const unpublished = toReviewUnpublishedOutboxEvent({
      userId: USER_ID,
      bookId: BOOK_ID,
      reviewId: REVIEW_ID,
      rating: 5,
    });

    expect(published.aggregateId).toBe(REVIEW_ID);
    expect(unpublished.aggregateId).toBe(REVIEW_ID);
  });
});