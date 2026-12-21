import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const myFollowingMock = vi.fn();
const authUserId = vi.fn<() => string | null>(() => 'me');

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { userId: string | null }) => unknown) =>
    selector({ userId: authUserId() }),
}));

vi.mock('@/hooks/use-social', () => ({
  useMyFollowing: () => myFollowingMock(),
  useFollowUser: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useUnfollowUser: () => ({ isPending: false, mutateAsync: vi.fn() }),
  isFollowingUser: (
    data: { following: { id: string }[] } | undefined,
    userId: string,
  ) => data?.following.some((row) => row.id === userId) ?? false,
}));

import { FollowButton } from '@/components/social/follow-button';

afterEach(() => {
  cleanup();
});

describe('FollowButton', () => {
  beforeEach(() => {
    myFollowingMock.mockReturnValue({
      data: { following: [] },
      isLoading: false,
    });
  });

  it('hides on own profile', () => {
    const { container } = render(<FollowButton userId="me" />);
    expect(container.firstChild).toBeNull();
  });

  it('shows Follow when not following', () => {
    render(<FollowButton userId="stranger" />);
    expect(screen.getByRole('button', { name: 'Follow' })).toBeTruthy();
  });

  it('shows Following when already following', () => {
    myFollowingMock.mockReturnValue({
      data: {
        following: [
          { id: 'other', displayName: 'Other', avatarUrl: null },
        ],
      },
      isLoading: false,
    });
    render(<FollowButton userId="other" />);
    expect(screen.getByRole('button', { name: /Following/i })).toBeTruthy();
  });
});