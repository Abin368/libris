import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FriendsTabs, parseFriendsTab } from '@/components/friends/friends-tabs';

afterEach(() => {
  cleanup();
});

describe('FriendsTabs', () => {
  it('parses deep-link tabs and falls back to friends', () => {
    expect(parseFriendsTab('requests')).toBe('requests');
    expect(parseFriendsTab('blocked')).toBe('blocked');
    expect(parseFriendsTab('nope')).toBe('friends');
    expect(parseFriendsTab(null)).toBe('friends');
  });

  it('marks the active tab and shows the pending request count', () => {
    render(<FriendsTabs active="requests" onChange={vi.fn()} requestCount={3} />);

    const requests = screen.getByRole('tab', { name: /Requests/ });
    expect(requests.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText('3 pending')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Friends' }).getAttribute('tabindex')).toBe('-1');
  });

  it('supports arrow-key navigation', () => {
    const onChange = vi.fn();
    render(<FriendsTabs active="friends" onChange={onChange} requestCount={0} />);

    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('requests');
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('blocked');
  });
});
