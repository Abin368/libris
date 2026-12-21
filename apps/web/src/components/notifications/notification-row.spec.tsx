import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NotificationRow } from '@/components/notifications/notification-row';
import type { NotificationItem } from '@/lib/notifications';

afterEach(() => {
  cleanup();
});

const item: NotificationItem = {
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
};

describe('NotificationRow', () => {
  it('shows unread actions and view link', () => {
    const onMarkRead = vi.fn();
    const onDelete = vi.fn();
    render(
      <NotificationRow
        item={item}
        onMarkRead={onMarkRead}
        onDelete={onDelete}
      />,
    );

    expect(screen.getByText('New follower')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'View' }).getAttribute('href'),
    ).toBe('/users/22222222-2222-7222-8222-222222222222');
    screen.getByRole('button', { name: 'Mark read' }).click();
    expect(onMarkRead).toHaveBeenCalledWith(item.id);
  });

  it('offers a Respond link for incoming friend requests', () => {
    render(
      <NotificationRow
        item={{
          ...item,
          type: 'FRIEND_REQUEST_SENT',
          title: 'Friend request',
          message: 'Someone sent you a friend request',
        }}
        onMarkRead={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText('Friend request')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Respond' }).getAttribute('href'),
    ).toBe('/friends?tab=requests');
    expect(screen.getByRole('button', { name: 'Mark read' })).toBeTruthy();
  });

  it('hides mark read when already read', () => {
    render(
      <NotificationRow
        item={{ ...item, readAt: '2026-03-26T13:00:00.000Z' }}
        onMarkRead={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Mark read' })).toBeNull();
  });
});
