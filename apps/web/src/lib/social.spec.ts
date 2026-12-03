import { describe, expect, it } from 'vitest';

import {
  activityActionLabel,
  activityMetadataLine,
  actorInitials,
  describeActivity,
  displayActorName,
  type ActivityItem,
} from '@/lib/social';

const baseItem = (
  overrides: Partial<ActivityItem> = {},
): ActivityItem => ({
  id: 'act-1',
  activityType: 'READING_PROGRESS_UPDATED',
  occurredAt: '2026-03-01T12:00:00.000Z',
  actor: {
    id: 'user-1',
    displayName: 'Ada Lovelace',
    avatarUrl: null,
  },
  book: {
    id: 'book-1',
    title: 'Analytical Engine',
    authors: ['A. Lovelace'],
    coverImageUrl: null,
  },
  metadata: { currentPage: 50, totalPagesSnapshot: 100 },
  reviewId: null,
  libraryEntryId: 'lib-1',
  ...overrides,
});

describe('social copy helpers', () => {
  it('falls back display names and initials', () => {
    expect(displayActorName(null)).toBe('Libris reader');
    expect(actorInitials(null)).toBe('LR');
    expect(actorInitials('Jane Doe')).toBe('JD');
  });

  it('labels activities and metadata', () => {
    expect(activityActionLabel('BOOK_COMPLETED')).toBe('finished reading');
    expect(activityMetadataLine(baseItem())).toBe('Page 50 of 100 (50%)');
    expect(
      activityMetadataLine(
        baseItem({
          activityType: 'REVIEW_PUBLISHED',
          metadata: { rating: 4 },
        }),
      ),
    ).toBe('4 out of 5 stars');
  });

  it('describes an activity with book title', () => {
    expect(describeActivity(baseItem())).toContain('Ada Lovelace');
    expect(describeActivity(baseItem())).toContain('Analytical Engine');
  });
});