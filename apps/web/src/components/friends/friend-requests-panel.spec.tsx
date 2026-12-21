import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FriendRequestsPanel } from '@/components/friends/friend-requests-panel';
import { ApiError } from '@/lib/api-client';
import type { PaginatedFriendRequests } from '@/lib/friends';

const apiMock = vi.hoisted(() => ({
  listIncomingFriendRequests: vi.fn(),
  listOutgoingFriendRequests: vi.fn(),
  acceptFriendRequest: vi.fn(),
  rejectFriendRequest: vi.fn(),
  cancelFriendRequest: vi.fn(),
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

const empty: PaginatedFriendRequests = { items: [], total: 0, limit: 10, offset: 0 };

function requests(
  ...rows: Array<{ id: string; userId: string; name: string }>
): PaginatedFriendRequests {
  return {
    items: rows.map((row) => ({
      id: row.id,
      status: 'PENDING',
      createdAt: '2026-12-01T10:00:00.000Z',
      user: {
        id: row.userId,
        librisId: 'LB-7K3M9QX2',
        displayName: row.name,
        avatarUrl: null,
      },
    })),
    total: rows.length,
    limit: 10,
    offset: 0,
  };
}

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <FriendRequestsPanel />
    </QueryClientProvider>,
  );
}

describe('FriendRequestsPanel', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
  });

  afterEach(() => {
    cleanup();
  });

  it('shows loading and then empty states', async () => {
    apiMock.listIncomingFriendRequests.mockResolvedValue(empty);
    apiMock.listOutgoingFriendRequests.mockResolvedValue(empty);
    renderPanel();

    expect(screen.getByText('Loading requests…')).toBeTruthy();
    expect(await screen.findByText('No pending requests.')).toBeTruthy();
    expect(screen.getByText('You have no outgoing requests.')).toBeTruthy();
  });

  it('shows an error with retry when requests fail to load', async () => {
    apiMock.listIncomingFriendRequests
      .mockRejectedValueOnce(new ApiError(500, 'boom', null))
      .mockResolvedValueOnce(requests({ id: 'r1', userId: 'u1', name: 'Ada' }));
    apiMock.listOutgoingFriendRequests.mockResolvedValue(empty);
    renderPanel();

    expect(await screen.findByText('Could not load friend requests.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Ada')).toBeTruthy();
  });

  it('accepts an incoming request once and refreshes the list', async () => {
    apiMock.listIncomingFriendRequests
      .mockResolvedValueOnce(requests({ id: 'r1', userId: 'u1', name: 'Ada' }))
      .mockResolvedValue(empty);
    apiMock.listOutgoingFriendRequests.mockResolvedValue(empty);
    let resolveAccept!: (value: unknown) => void;
    apiMock.acceptFriendRequest.mockReturnValue(
      new Promise((resolve) => {
        resolveAccept = resolve;
      }),
    );
    renderPanel();

    const accept = await screen.findByRole('button', {
      name: 'Accept friend request from Ada',
    });
    await userEvent.click(accept);
    await userEvent.click(accept);

    expect(apiMock.acceptFriendRequest).toHaveBeenCalledTimes(1);
    expect(apiMock.acceptFriendRequest).toHaveBeenCalledWith('r1');
    expect((accept as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Reject friend request from Ada' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    resolveAccept({
      requestId: 'r1',
      status: 'ACCEPTED',
      friendshipId: 'f1',
      user: { id: 'u1', librisId: null, displayName: 'Ada', avatarUrl: null },
    });
    expect(await screen.findByText('No pending requests.')).toBeTruthy();
  });

  it('shows a neutral message when rejecting a request from a blocked reader', async () => {
    apiMock.listIncomingFriendRequests.mockResolvedValue(
      requests({ id: 'r1', userId: 'u1', name: 'Ada' }),
    );
    apiMock.listOutgoingFriendRequests.mockResolvedValue(empty);
    apiMock.rejectFriendRequest.mockRejectedValue(
      new ApiError(404, 'Friend request not found', null),
    );
    renderPanel();

    await userEvent.click(
      await screen.findByRole('button', { name: 'Reject friend request from Ada' }),
    );

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'This reader is no longer available.',
    );
    expect(apiMock.rejectFriendRequest).toHaveBeenCalledWith('r1');
  });

  it('cancels an outgoing request', async () => {
    apiMock.listIncomingFriendRequests.mockResolvedValue(empty);
    apiMock.listOutgoingFriendRequests
      .mockResolvedValueOnce(requests({ id: 'r9', userId: 'u9', name: 'Grace' }))
      .mockResolvedValue(empty);
    apiMock.cancelFriendRequest.mockResolvedValue(null);
    renderPanel();

    const sent = await screen.findByRole('heading', { name: /Sent/ });
    const section = sent.closest('section')!;
    await userEvent.click(
      await within(section).findByRole('button', {
        name: 'Cancel friend request to Grace',
      }),
    );

    expect(apiMock.cancelFriendRequest).toHaveBeenCalledWith('r9');
    await waitFor(() =>
      expect(screen.getByText('You have no outgoing requests.')).toBeTruthy(),
    );
  });
});
