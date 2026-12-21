'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';

import { socialKeys } from '@/hooks/use-social';
import { api, ApiError } from '@/lib/api-client';
import {
  relationshipAfterSend,
  type PaginatedBlocks,
  type PaginatedDiscovery,
  type PaginatedFriendRequests,
  type PaginatedFriends,
  type RelationshipStatus,
  type SendFriendRequestInput,
} from '@/lib/friends';
import type { ListSocialParams } from '@/lib/social';
import { useAuthStore } from '@/stores/auth-store';

export const friendKeys = {
  all: ['friends'] as const,
  discoveryAll: () => [...friendKeys.all, 'discovery'] as const,
  discovery: (q: string, params: ListSocialParams) =>
    [...friendKeys.discoveryAll(), q, params] as const,
  relationship: (userId: string) =>
    [...friendKeys.all, 'relationship', userId] as const,
  friendsAll: () => [...friendKeys.all, 'list'] as const,
  friends: (params: ListSocialParams) =>
    [...friendKeys.friendsAll(), params] as const,
  incomingAll: () => [...friendKeys.all, 'incoming'] as const,
  incoming: (params: ListSocialParams) =>
    [...friendKeys.incomingAll(), params] as const,
  outgoingAll: () => [...friendKeys.all, 'outgoing'] as const,
  outgoing: (params: ListSocialParams) =>
    [...friendKeys.outgoingAll(), params] as const,
  blocksAll: () => [...friendKeys.all, 'blocks'] as const,
  blocks: (params: ListSocialParams) =>
    [...friendKeys.blocksAll(), params] as const,
};

type QueryOptions<T> = Omit<
  UseQueryOptions<T, ApiError>,
  'queryKey' | 'queryFn'
>;

function useHasAccessToken(): boolean {
  return useAuthStore((state) => Boolean(state.accessToken));
}

function setRelationship(
  queryClient: QueryClient,
  userId: string,
  relationship: RelationshipStatus,
): void {
  queryClient.setQueriesData<PaginatedDiscovery>(
    { queryKey: friendKeys.discoveryAll() },
    (page) =>
      page
        ? {
            ...page,
            items: page.items.map((item) =>
              item.id === userId ? { ...item, relationship } : item,
            ),
          }
        : page,
  );
  if (queryClient.getQueryData(friendKeys.relationship(userId)) !== undefined) {
    queryClient.setQueryData<RelationshipStatus | null>(
      friendKeys.relationship(userId),
      relationship,
    );
  }
}

function removeFromDiscovery(queryClient: QueryClient, userId: string): void {
  queryClient.setQueriesData<PaginatedDiscovery>(
    { queryKey: friendKeys.discoveryAll() },
    (page) =>
      page
        ? {
            ...page,
            items: page.items.filter((item) => item.id !== userId),
          }
        : page,
  );
}

/** A stale row (404 / 409) means the list on screen no longer matches. */
function invalidateOnStaleError(
  queryClient: QueryClient,
  error: unknown,
  keys: ReadonlyArray<readonly unknown[]>,
): Promise<unknown> | undefined {
  if (
    error instanceof ApiError &&
    (error.status === 404 || error.status === 409)
  ) {
    return Promise.all(
      keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  }
  return undefined;
}

export function useReaderSearch(
  q: string | null,
  params: ListSocialParams = {},
  options?: QueryOptions<PaginatedDiscovery>,
) {
  const enabled = useHasAccessToken() && q !== null;
  return useQuery({
    queryKey: friendKeys.discovery(q ?? '', params),
    queryFn: () => api.searchReaders({ q: q!, ...params }),
    enabled,
    placeholderData: (previous) => previous,
    ...options,
  });
}

/**
 * Relationship between the viewer and one reader. There is no dedicated
 * endpoint, so this uses an exact Libris ID discovery lookup. `null` means the
 * reader is not discoverable (missing or blocked in either direction).
 */
export function useRelationship(
  userId: string | undefined,
  librisId: string | null | undefined,
  options?: QueryOptions<RelationshipStatus | null>,
) {
  const enabled = useHasAccessToken() && Boolean(userId) && Boolean(librisId);
  return useQuery({
    queryKey: friendKeys.relationship(userId ?? ''),
    queryFn: async () => {
      const page = await api.searchReaders({ q: librisId!, limit: 1 });
      return page.items.find((item) => item.id === userId)?.relationship ?? null;
    },
    enabled,
    ...options,
  });
}

export function useFriends(
  params: ListSocialParams = {},
  options?: QueryOptions<PaginatedFriends>,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: friendKeys.friends(params),
    queryFn: () => api.listFriends(params),
    enabled,
    ...options,
  });
}

export function useIncomingFriendRequests(
  params: ListSocialParams = {},
  options?: QueryOptions<PaginatedFriendRequests>,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: friendKeys.incoming(params),
    queryFn: () => api.listIncomingFriendRequests(params),
    enabled,
    ...options,
  });
}

export function useOutgoingFriendRequests(
  params: ListSocialParams = {},
  options?: QueryOptions<PaginatedFriendRequests>,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: friendKeys.outgoing(params),
    queryFn: () => api.listOutgoingFriendRequests(params),
    enabled,
    ...options,
  });
}

export function useBlockedUsers(
  params: ListSocialParams = {},
  options?: QueryOptions<PaginatedBlocks>,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: friendKeys.blocks(params),
    queryFn: () => api.listBlocks(params),
    enabled,
    ...options,
  });
}

export function useSendFriendRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SendFriendRequestInput) => api.sendFriendRequest(input),
    onSuccess: (result) => {
      setRelationship(
        queryClient,
        result.user.id,
        relationshipAfterSend(result.outcome),
      );
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: friendKeys.outgoingAll() }),
        queryClient.invalidateQueries({ queryKey: friendKeys.incomingAll() }),
        queryClient.invalidateQueries({ queryKey: friendKeys.friendsAll() }),
      ]);
    },
  });
}

export function useAcceptFriendRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId: string) => api.acceptFriendRequest(requestId),
    onSuccess: (result) => {
      setRelationship(queryClient, result.user.id, 'friends');
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: friendKeys.incomingAll() }),
        queryClient.invalidateQueries({ queryKey: friendKeys.friendsAll() }),
      ]);
    },
    onError: (error) =>
      invalidateOnStaleError(queryClient, error, [friendKeys.incomingAll()]),
  });
}

export function useRejectFriendRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId }: { requestId: string; userId: string }) =>
      api.rejectFriendRequest(requestId),
    onSuccess: (_result, { userId }) => {
      setRelationship(queryClient, userId, 'none');
      return queryClient.invalidateQueries({
        queryKey: friendKeys.incomingAll(),
      });
    },
    onError: (error) =>
      invalidateOnStaleError(queryClient, error, [friendKeys.incomingAll()]),
  });
}

export function useCancelFriendRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId }: { requestId: string; userId: string }) =>
      api.cancelFriendRequest(requestId),
    onSuccess: (_result, { userId }) => {
      setRelationship(queryClient, userId, 'none');
      return queryClient.invalidateQueries({
        queryKey: friendKeys.outgoingAll(),
      });
    },
    onError: (error) =>
      invalidateOnStaleError(queryClient, error, [friendKeys.outgoingAll()]),
  });
}

export function useUnfriend() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api.unfriend(userId),
    onSuccess: (_result, userId) => {
      setRelationship(queryClient, userId, 'none');
      return queryClient.invalidateQueries({
        queryKey: friendKeys.friendsAll(),
      });
    },
  });
}

export function useBlockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api.blockUser(userId),
    onSuccess: (_result, userId) => {
      removeFromDiscovery(queryClient, userId);
      queryClient.removeQueries({ queryKey: friendKeys.relationship(userId) });
      // Blocking tears down friendship, requests and follows server-side, and
      // the blocked profile / activity now answer 404.
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: friendKeys.friendsAll() }),
        queryClient.invalidateQueries({ queryKey: friendKeys.incomingAll() }),
        queryClient.invalidateQueries({ queryKey: friendKeys.outgoingAll() }),
        queryClient.invalidateQueries({ queryKey: friendKeys.blocksAll() }),
        queryClient.invalidateQueries({ queryKey: socialKeys.all }),
      ]);
    },
  });
}

export function useUnblockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api.unblockUser(userId),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: friendKeys.blocksAll() }),
        queryClient.invalidateQueries({ queryKey: socialKeys.all }),
      ]),
  });
}
