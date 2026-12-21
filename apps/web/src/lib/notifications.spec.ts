import { describe, expect, it } from 'vitest';

import {
  adminNotificationHref,
  notificationHref,
  notificationLinkLabel,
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

  it('links friend requests to the requests tab', () => {
    expect(
      notificationHref(
        item({ type: 'FRIEND_REQUEST_SENT', title: 'Friend request' }),
      ),
    ).toBe('/friends?tab=requests');
    expect(
      notificationLinkLabel(item({ type: 'FRIEND_REQUEST_SENT' })),
    ).toBe('Respond');
  });

  it('links accepted friend requests to the new friend profile', () => {
    const accepted = item({ type: 'FRIEND_REQUEST_ACCEPTED' });
    expect(notificationHref(accepted)).toBe(
      '/users/22222222-2222-7222-8222-222222222222',
    );
    expect(notificationLinkLabel(accepted)).toBe('View');
  });

  it('links like and comment notifications to the activity page', () => {
    for (const type of ['ACTIVITY_LIKED', 'ACTIVITY_COMMENTED'] as const) {
      expect(
        notificationHref(
          item({
            type,
            resourceType: 'ACTIVITY',
            resourceId: '66666666-6666-7666-8666-666666666666',
          }),
        ),
      ).toBe('/activity/66666666-6666-7666-8666-666666666666');
    }
  });

  it('links cover-report notifications to the admin covers page', () => {
    expect(
      notificationHref(
        item({
          type: 'COVER_ISSUE_REPORTED',
          resourceType: 'COVER_REPORT',
          resourceId: '55555555-5555-7555-8555-555555555555',
        }),
      ),
    ).toBe(
      '/admin/catalog/covers?reportId=55555555-5555-7555-8555-555555555555',
    );
  });
});

describe('adminNotificationHref', () => {
  it('keeps cover reports on the admin covers deep link', () => {
    expect(
      adminNotificationHref(
        item({
          type: 'COVER_ISSUE_REPORTED',
          resourceType: 'COVER_REPORT',
          resourceId: 'report-1',
        }),
      ),
    ).toBe('/admin/catalog/covers?reportId=report-1');
  });

  it('keeps non-admin social types inside the admin notifications page', () => {
    expect(adminNotificationHref(item())).toBe('/admin/notifications');
    expect(adminNotificationHref(item({ type: 'FRIEND_REQUEST_SENT' }))).toBe(
      '/admin/notifications',
    );
  });
});
