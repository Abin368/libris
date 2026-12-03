import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ActivityCard } from '@/components/social/activity-card';
import type { ActivityItem } from '@/lib/social';

afterEach(() => {
  cleanup();
});

const sample: ActivityItem = {
  id: 'a1',
  activityType: 'BOOK_ADDED_TO_LIBRARY',
  occurredAt: '2026-02-01T00:00:00.000Z',
  actor: { id: 'u1', displayName: 'Sam Reader', avatarUrl: null },
  book: {
    id: 'b1',
    title: 'The Book',
    authors: ['Author One'],
    coverImageUrl: null,
  },
  metadata: {},
  reviewId: null,
  libraryEntryId: 'e1',
};

describe('ActivityCard', () => {
  it('links actor and book; handles missing book', () => {
    const { rerender } = render(<ActivityCard item={sample} />);
    const actor = screen.getByRole('link', { name: 'Sam Reader' });
    expect(actor.getAttribute('href')).toBe('/users/u1');
    expect(screen.getByRole('link', { name: 'The Book' }).getAttribute('href')).toBe(
      '/books/b1',
    );

    rerender(
      <ActivityCard
        item={{
          ...sample,
          book: null,
          activityType: 'REVIEW_PUBLISHED',
        }}
      />,
    );
    expect(screen.getByText('Book details unavailable')).toBeTruthy();
  });
});