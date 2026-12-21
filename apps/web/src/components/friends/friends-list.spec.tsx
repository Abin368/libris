import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BlockedList } from '@/components/friends/blocked-list';
import { FriendsList } from '@/components/friends/friends-list';
import { ApiError } from '@/lib/api-client';

const apiMock = vi.hoisted(() => ({
  listFriends: vi.fn(),
  unfriend: vi.fn(),
  blockUser: vi.fn(),
  listBlocks: vi.fn(),
  unblockUser: vi.fn(),
}));

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  api: apiMock,
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { accessToken: string | null }) => unknown) =>
    selector({ accessToken: 'token' }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const profile = {
  id: 'u2',
  librisId: 'LB-7K3M9QX2',
  displayName: 'Ada Lovelace',
  avatarUrl: null,
};

const friendsPage = {
  items: [{ userId: 'u2', since: '2026-11-01T00:00:00.000Z', profile }],
  total: 1,
  limit: 20,
  offset: 0,
};
const emptyPage = { items: [], total: 0, limit: 20, offset: 0 };

function renderWithClient(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('FriendsList', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
  });

  afterEach(() => {
    cleanup();
  });

  it('shows an empty state with a shortcut to discovery', async () => {
    apiMock.listFriends.mockResolvedValue(emptyPage);
    const onFindReaders = vi.fn();
    renderWithClient(<FriendsList onFindReaders={onFindReaders} />);

    expect(screen.getByText('Loading friends…')).toBeTruthy();
    await userEvent.click(await screen.findByRole('button', { name: 'Find readers' }));
    expect(onFindReaders).toHaveBeenCalled();
  });

  it('links friends to their profiles', async () => {
    apiMock.listFriends.mockResolvedValue(friendsPage);
    renderWithClient(<FriendsList />);

    const link = await screen.findByRole('link', { name: /Ada Lovelace/ });
    expect(link.getAttribute('href')).toBe('/users/u2');
    expect(screen.getByText('LB-7K3M9QX2')).toBeTruthy();
  });

  it('unfriends only after confirmation and updates the list', async () => {
    apiMock.listFriends.mockResolvedValueOnce(friendsPage).mockResolvedValue(emptyPage);
    apiMock.unfriend.mockResolvedValue(null);
    renderWithClient(<FriendsList />);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Actions for Ada Lovelace' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Unfriend' }));
    expect(
      screen.getByRole('alertdialog', { name: 'Remove Ada Lovelace as a friend?' }),
    ).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(apiMock.unfriend).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Ada Lovelace' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Unfriend' }));
    await userEvent.click(screen.getByRole('button', { name: 'Unfriend' }));

    expect(apiMock.unfriend).toHaveBeenCalledTimes(1);
    expect(apiMock.unfriend).toHaveBeenCalledWith('u2');
    expect(await screen.findByText(/No friends yet/)).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('keeps the dialog open with an error when blocking fails', async () => {
    apiMock.listFriends.mockResolvedValue(friendsPage);
    apiMock.blockUser.mockRejectedValue(new ApiError(500, 'boom', null));
    renderWithClient(<FriendsList />);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Actions for Ada Lovelace' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Block' }));
    await userEvent.click(screen.getByRole('button', { name: 'Block' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not block this reader.',
    );
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });
});

describe('BlockedList', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the empty state', async () => {
    apiMock.listBlocks.mockResolvedValue(emptyPage);
    renderWithClient(<BlockedList />);
    expect(await screen.findByText('You haven’t blocked anyone.')).toBeTruthy();
  });

  it('does not link to blocked profiles and unblocks on request', async () => {
    apiMock.listBlocks
      .mockResolvedValueOnce({
        items: [{ userId: 'u2', createdAt: '2026-11-01T00:00:00.000Z', profile }],
        total: 1,
        limit: 20,
        offset: 0,
      })
      .mockResolvedValue(emptyPage);
    apiMock.unblockUser.mockResolvedValue(null);
    renderWithClient(<BlockedList />);

    expect(await screen.findByText('Ada Lovelace')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Unblock Ada Lovelace' }));

    expect(apiMock.unblockUser).toHaveBeenCalledWith('u2');
    expect(await screen.findByText('You haven’t blocked anyone.')).toBeTruthy();
  });
});
