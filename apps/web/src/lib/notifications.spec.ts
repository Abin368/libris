import { describe, expect, it } from 'vitest';

import {
  notificationHref,
  type NotificationItem,
} from '@/lib/notifications';

function item(
  overrides: Partial<NotificationItem> = {},
): NotificationItem {
  return {
    id: '11111111-1111-7111-8111-111111111111',
    type: 'USER_FOLLOWED',
    actorId: '22222222-2222-7222-8222-222222222222',
    resourceType: 'USER',
    resourceId: '22222222-2222-7222-8222-222222222222',
    title: 'New follower',
    message: 'Someone started following you',
    readAt: null,
    createdAt: '2026-03-26T12:00:00.000Z',
    eventId: '33333333-3333-7333-8333-333333333333',
    ...overrides,
  };
}

describe('notificationHref', () => {
  it('links follow notifications to the actor profile', () => {
    expect(notificationHref(item())).toBe(
      '/users/22222222-2222-7222-8222-222222222222',
    );
  });

  it('links book activity to the catalog book page', () => {
    expect(
      notificationHref(
        item({
          type: 'BOOK_COMPLETED',
          resourceType: 'BOOK',
          resourceId: '44444444-4444-7444-8444-444444444444',
        }),
      ),
    ).toBe('/books/44444444-4444-7444-8444-444444444444');
  });

  it('returns null when nothing is linkable', () => {
    expect(
      notificationHref(
        item({
          type: 'READING_STARTED',
          actorId: null,
          resourceType: null,
          resourceId: null,
        }),
      ),
    ).toBeNull();
  });
});
