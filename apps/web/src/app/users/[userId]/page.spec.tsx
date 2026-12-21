import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import UserProfilePage from '@/app/users/[userId]/page';
import { ApiError } from '@/lib/api-client';

const apiMock = vi.hoisted(() => ({
  getUserProfile: vi.fn(),
  listFollowers: vi.fn(),
  listFollowing: vi.fn(),
  listUserActivities: vi.fn(),
  myFollowing: vi.fn(),
  myFollowCounts: vi.fn(),
  searchReaders: vi.fn(),
  sendFriendRequest: vi.fn(),
  blockUser: vi.fn(),
  unfriend: vi.fn(),
}));

const navigation = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  api: apiMock,
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (
    selector: (state: { accessToken: string | null; userId: string | null }) => unknown,
  ) => selector({ accessToken: 'token', userId: 'me' }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ userId: 'u2' }),
  useRouter: () => ({ replace: navigation.replace }),
  usePathname: () => '/users/u2',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/components/site-header', () => ({
  SiteHeader: () => <header />,
}));

const emptyList = { items: [], total: 0, limit: 1, offset: 0 };

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <UserProfilePage />
    </QueryClientProvider>,
  );
}

describe('UserProfilePage friendship integration', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
    navigation.replace.mockReset();
    apiMock.listFollowers.mockResolvedValue(emptyList);
    apiMock.listFollowing.mockResolvedValue(emptyList);
    apiMock.listUserActivities.mockResolvedValue({ ...emptyList, limit: 8 });
    apiMock.myFollowing.mockResolvedValue({ following: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('hides a blocked profile and never requests its social content', async () => {
    apiMock.getUserProfile.mockRejectedValue(new ApiError(404, 'Profile not found', null));
    renderPage();

    expect(await screen.findByText('Profile unavailable')).toBeTruthy();
    expect(apiMock.getUserProfile).toHaveBeenCalledTimes(1);
    expect(apiMock.listUserActivities).not.toHaveBeenCalled();
    expect(apiMock.listFollowers).not.toHaveBeenCalled();
    expect(apiMock.searchReaders).not.toHaveBeenCalled();
    expect(screen.queryByText('Recent activity')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Manage blocked readers' }).getAttribute('href'),
    ).toBe('/friends?tab=blocked');
  });

  it('keeps the generic retry for non-404 failures', async () => {
    apiMock.getUserProfile.mockRejectedValue(new ApiError(503, 'down', null));
    renderPage();

    // Non-404 failures keep the app's single retry, which waits ~1s.
    expect(
      await screen.findByText('Could not load this profile.', undefined, {
        timeout: 4000,
      }),
    ).toBeTruthy();
    expect(apiMock.getUserProfile).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Profile unavailable')).toBeNull();
  });

  it('shows the Libris ID and relationship-aware friend action', async () => {
    apiMock.getUserProfile.mockResolvedValue({
      id: 'u2',
      librisId: 'LB-7K3M9QX2',
      displayName: 'Ada Lovelace',
      bio: null,
      avatarUrl: null,
    });
    apiMock.searchReaders.mockResolvedValue({
      items: [
        {
          id: 'u2',
          librisId: 'LB-7K3M9QX2',
          displayName: 'Ada Lovelace',
          bio: null,
          avatarUrl: null,
          relationship: 'none',
        },
      ],
      total: 1,
      limit: 1,
      offset: 0,
    });
    renderPage();

    expect(await screen.findByText('LB-7K3M9QX2')).toBeTruthy();
    expect(
      await screen.findByRole('button', { name: 'Add Ada Lovelace as a friend' }),
    ).toBeTruthy();
    expect(apiMock.searchReaders).toHaveBeenCalledWith({ q: 'LB-7K3M9QX2', limit: 1 });
    await waitFor(() => expect(apiMock.listUserActivities).toHaveBeenCalled());
  });

  it('blocks after confirmation and redirects to the blocked list', async () => {
    apiMock.getUserProfile
      .mockResolvedValueOnce({
        id: 'u2',
        librisId: 'LB-7K3M9QX2',
        displayName: 'Ada Lovelace',
        bio: null,
        avatarUrl: null,
      })
      .mockRejectedValue(new ApiError(404, 'Profile not found', null));
    apiMock.searchReaders.mockResolvedValue({ items: [], total: 0, limit: 1, offset: 0 });
    apiMock.blockUser.mockResolvedValue({ blockedId: 'u2' });
    renderPage();

    await userEvent.click(
      await screen.findByRole('button', { name: 'More actions for Ada Lovelace' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Block' }));
    await userEvent.click(screen.getByRole('button', { name: 'Block' }));

    expect(apiMock.blockUser).toHaveBeenCalledWith('u2');
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('/friends?tab=blocked'),
    );
  });
});
