import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReaderSearch } from '@/components/friends/reader-search';
import { ApiError } from '@/lib/api-client';
import type { DiscoveryItem, PaginatedDiscovery } from '@/lib/friends';

const apiMock = vi.hoisted(() => ({
  searchReaders: vi.fn(),
  sendFriendRequest: vi.fn(),
  blockUser: vi.fn(),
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

function reader(overrides: Partial<DiscoveryItem> = {}): DiscoveryItem {
  return {
    id: 'u2',
    librisId: 'LB-7K3M9QX2',
    displayName: 'Ada Lovelace',
    bio: 'Reads engines.',
    avatarUrl: null,
    relationship: 'none',
    ...overrides,
  };
}

function page(...items: DiscoveryItem[]): PaginatedDiscovery {
  return { items, total: items.length, limit: 10, offset: 0 };
}

function renderSearch() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ReaderSearch debounceMs={0} />
    </QueryClientProvider>,
  );
}

describe('ReaderSearch', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
  });

  afterEach(() => {
    cleanup();
  });

  it('waits for two characters before searching', async () => {
    renderSearch();
    await userEvent.type(screen.getByRole('searchbox'), 'a');

    expect(screen.getByText('Type at least 2 characters.')).toBeTruthy();
    expect(apiMock.searchReaders).not.toHaveBeenCalled();
  });

  it('searches by Libris ID and shows the public profile with its ID', async () => {
    apiMock.searchReaders.mockResolvedValue(page(reader()));
    renderSearch();

    await userEvent.type(screen.getByRole('searchbox'), 'LB-7K3M9QX2');

    expect(await screen.findByText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByText('LB-7K3M9QX2')).toBeTruthy();
    expect(screen.getByText('Reads engines.')).toBeTruthy();
    expect(apiMock.searchReaders).toHaveBeenLastCalledWith({
      q: 'LB-7K3M9QX2',
      limit: 10,
      offset: 0,
    });
  });

  it('shows an empty state for unknown readers', async () => {
    apiMock.searchReaders.mockResolvedValue(page());
    renderSearch();

    await userEvent.type(screen.getByRole('searchbox'), 'LB-ZZZZZZZZ');

    expect(
      await screen.findByText('No reader found with that Libris ID.'),
    ).toBeTruthy();
  });

  it('reflects existing relationships', async () => {
    apiMock.searchReaders.mockResolvedValue(
      page(
        reader({ id: 'a', displayName: 'Ada Friend', relationship: 'friends' }),
        reader({ id: 'b', displayName: 'Ada Pending', relationship: 'outgoing_pending' }),
        reader({ id: 'c', displayName: 'Ada Asker', relationship: 'incoming_pending' }),
      ),
    );
    renderSearch();

    await userEvent.type(screen.getByRole('searchbox'), 'Ada');

    expect(await screen.findByText('Friends')).toBeTruthy();
    expect(screen.getByText('Requested')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Accept friend request from Ada Asker' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Add .* as a friend$/ })).toBeNull();
  });

  it('sends a friend request and switches to Requested', async () => {
    apiMock.searchReaders.mockResolvedValue(page(reader()));
    apiMock.sendFriendRequest.mockResolvedValue({
      requestId: 'r1',
      status: 'PENDING',
      outcome: 'created',
      friendshipId: null,
      user: { id: 'u2', librisId: 'LB-7K3M9QX2', displayName: 'Ada Lovelace', avatarUrl: null },
    });
    renderSearch();

    await userEvent.type(screen.getByRole('searchbox'), 'Ada');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Add Ada Lovelace as a friend' }),
    );

    expect(apiMock.sendFriendRequest).toHaveBeenCalledWith({ userId: 'u2' });
    expect(await screen.findByText('Requested')).toBeTruthy();
    expect(screen.getByText('Friend request sent.')).toBeTruthy();
  });

  it('reports a blocked / unavailable reader when sending fails with 404', async () => {
    apiMock.searchReaders.mockResolvedValue(page(reader()));
    apiMock.sendFriendRequest.mockRejectedValue(new ApiError(404, 'User not found', null));
    renderSearch();

    await userEvent.type(screen.getByRole('searchbox'), 'Ada');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Add Ada Lovelace as a friend' }),
    );

    expect((await screen.findByRole('alert')).textContent).toBe(
      'This reader is no longer available.',
    );
    expect(
      screen.getByRole('button', { name: 'Add Ada Lovelace as a friend' }),
    ).toBeTruthy();
  });

  it('confirms before blocking and removes the reader from results', async () => {
    apiMock.searchReaders.mockResolvedValue(page(reader()));
    apiMock.blockUser.mockResolvedValue({ blockedId: 'u2' });
    renderSearch();

    await userEvent.type(screen.getByRole('searchbox'), 'Ada');
    await userEvent.click(
      await screen.findByRole('button', { name: 'More actions for Ada Lovelace' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Block' }));

    expect(screen.getByRole('alertdialog', { name: 'Block Ada Lovelace?' })).toBeTruthy();
    expect(apiMock.blockUser).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Block' }));

    expect(apiMock.blockUser).toHaveBeenCalledWith('u2');
    expect(await screen.findByText(/No readers found/)).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('shows a search error with retry', async () => {
    let available = false;
    apiMock.searchReaders.mockImplementation(() =>
      available
        ? Promise.resolve(page(reader()))
        : Promise.reject(new ApiError(500, 'boom', null)),
    );
    renderSearch();

    await userEvent.type(screen.getByRole('searchbox'), 'Ada');
    expect(await screen.findByText('Search failed.')).toBeTruthy();
    available = true;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Ada Lovelace')).toBeTruthy();
  });
});
