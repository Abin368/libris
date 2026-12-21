import { describe, expect, it } from 'vitest';

import {
  activityActionLabel,
  activityMetadataLine,
  activityProgress,
  actorInitials,
  describeActivity,
  displayActorName,
  engagementErrorMessage,
  formatCommentCount,
  formatLikeCount,
  parseActivityIdParam,
  type ActivityItem,
} from '@/lib/social';

describe('parseActivityIdParam', () => {
  const id = '0192f5a0-0000-7000-8000-0000000000a1';

  it('accepts a plain or percent-encoded UUID', () => {
    expect(parseActivityIdParam(id)).toBe(id);
    expect(parseActivityIdParam(encodeURIComponent(id))).toBe(id);
  });

  it.each([
    ['malformed encoding', '%E0%A4%A'],
    ['lone percent', '%'],
    ['non-UUID', 'abc'],
    ['path traversal', '..%2F..%2Fadmin'],
    ['empty', ''],
    ['missing', undefined],
    ['array', [id, id]],
  ])('returns null for %s without throwing', (_label, raw) => {
    expect(() => parseActivityIdParam(raw)).not.toThrow();
    expect(parseActivityIdParam(raw)).toBeNull();
  });
});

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

  it('derives bounded progress only for progress activities', () => {
    expect(activityProgress(baseItem())).toEqual({
      currentPage: 50,
      totalPages: 100,
      percent: 50,
    });
    expect(
      activityProgress(
        baseItem({ metadata: { currentPage: 140, totalPagesSnapshot: 100 } }),
      )?.percent,
    ).toBe(100);
    expect(
      activityProgress(baseItem({ metadata: { currentPage: 12 } })),
    ).toEqual({ currentPage: 12, totalPages: null, percent: null });
    expect(activityProgress(baseItem({ metadata: {} }))).toBeNull();
    expect(
      activityProgress(baseItem({ activityType: 'BOOK_COMPLETED' })),
    ).toBeNull();
  });

  it('formats engagement counts and errors', () => {
    expect(formatLikeCount(1)).toBe('1 like');
    expect(formatLikeCount(3)).toBe('3 likes');
    expect(formatCommentCount(0)).toBe('0 comments');
    expect(engagementErrorMessage(404)).toMatch(/no longer available/);
    expect(engagementErrorMessage(503)).toMatch(/not available yet/);
    expect(engagementErrorMessage(undefined)).toMatch(/went wrong/);
  });

  it('describes an activity with book title', () => {
    expect(describeActivity(baseItem())).toContain('Ada Lovelace');
    expect(describeActivity(baseItem())).toContain('Analytical Engine');
  });
});