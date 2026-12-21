import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  friendKeys,
  useAcceptFriendRequest,
  useBlockUser,
  useRelationship,
  useSendFriendRequest,
} from '@/hooks/use-friends';
import { socialKeys } from '@/hooks/use-social';
import { ApiError } from '@/lib/api-client';
import type { PaginatedDiscovery } from '@/lib/friends';

const apiMock = vi.hoisted(() => ({
  searchReaders: vi.fn(),
  sendFriendRequest: vi.fn(),
  acceptFriendRequest: vi.fn(),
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

const discoveryPage: PaginatedDiscovery = {
  items: [
    {
      id: 'u2',
      librisId: 'LB-7K3M9QX2',
      displayName: 'Ada',
      bio: null,
      avatarUrl: null,
      relationship: 'none',
    },
    {
      id: 'u3',
      librisId: 'LB-8K3M9QX2',
      displayName: 'Adam',
      bio: null,
      avatarUrl: null,
      relationship: 'none',
    },
  ],
  total: 2,
  limit: 10,
  offset: 0,
};

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('use-friends', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
  });

  it('updates cached discovery results after sending a request', async () => {
    const { queryClient, wrapper } = setup();
    const key = friendKeys.discovery('ad', { limit: 10, offset: 0 });
    queryClient.setQueryData(key, discoveryPage);
    apiMock.sendFriendRequest.mockResolvedValue({
      requestId: 'r1',
      status: 'PENDING',
      outcome: 'created',
      friendshipId: null,
      user: { id: 'u2', librisId: 'LB-7K3M9QX2', displayName: 'Ada', avatarUrl: null },
    });

    const { result } = renderHook(() => useSendFriendRequest(), { wrapper });
    await result.current.mutateAsync({ userId: 'u2' });

    const cached = queryClient.getQueryData<PaginatedDiscovery>(key)!;
    expect(cached.items.map((item) => item.relationship)).toEqual([
      'outgoing_pending',
      'none',
    ]);
  });

  it('marks auto-accepted requests as friends', async () => {
    const { queryClient, wrapper } = setup();
    const key = friendKeys.discovery('ad', {});
    queryClient.setQueryData(key, discoveryPage);
    apiMock.sendFriendRequest.mockResolvedValue({
      requestId: 'r1',
      status: 'ACCEPTED',
      outcome: 'auto_accepted',
      friendshipId: 'f1',
      user: { id: 'u3', librisId: null, displayName: 'Adam', avatarUrl: null },
    });

    const { result } = renderHook(() => useSendFriendRequest(), { wrapper });
    await result.current.mutateAsync({ userId: 'u3' });

    expect(
      queryClient.getQueryData<PaginatedDiscovery>(key)!.items[1]!.relationship,
    ).toBe('friends');
  });

  it('removes blocked readers from results and refreshes social data', async () => {
    const { queryClient, wrapper } = setup();
    const key = friendKeys.discovery('ad', {});
    queryClient.setQueryData(key, discoveryPage);
    apiMock.blockUser.mockResolvedValue({ blockedId: 'u2' });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useBlockUser(), { wrapper });
    await result.current.mutateAsync('u2');

    expect(
      queryClient.getQueryData<PaginatedDiscovery>(key)!.items.map((i) => i.id),
    ).toEqual(['u3']);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: socialKeys.all });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: friendKeys.friendsAll() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: friendKeys.blocksAll() });
  });

  it('refreshes incoming requests when accepting a stale request fails', async () => {
    const { queryClient, wrapper } = setup();
    apiMock.acceptFriendRequest.mockRejectedValue(
      new ApiError(404, 'Friend request not found', null),
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useAcceptFriendRequest(), { wrapper });
    await expect(result.current.mutateAsync('r1')).rejects.toBeInstanceOf(ApiError);

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: friendKeys.incomingAll(),
    });
  });

  it('resolves a profile relationship via exact Libris ID lookup', async () => {
    const { wrapper } = setup();
    apiMock.searchReaders.mockResolvedValue({
      ...discoveryPage,
      items: [{ ...discoveryPage.items[0]!, relationship: 'incoming_pending' }],
    });

    const { result } = renderHook(() => useRelationship('u2', 'LB-7K3M9QX2'), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe('incoming_pending');
    expect(apiMock.searchReaders).toHaveBeenCalledWith({
      q: 'LB-7K3M9QX2',
      limit: 1,
    });
  });

  it('reports no relationship when the reader is not discoverable', async () => {
    const { wrapper } = setup();
    apiMock.searchReaders.mockResolvedValue({ items: [], total: 0, limit: 1, offset: 0 });

    const { result } = renderHook(() => useRelationship('u2', 'LB-7K3M9QX2'), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });
});
