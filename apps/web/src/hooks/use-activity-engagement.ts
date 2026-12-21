'use client';

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';

import { socialKeys } from '@/hooks/use-social';
import { api, type ApiError } from '@/lib/api-client';
import type {
  ActivityComment,
  ActivityEngagement,
  ActivityItem,
  FriendFeedPage,
  LikeState,
  PaginatedComments,
} from '@/lib/social';
import { useAuthStore } from '@/stores/auth-store';

const FEED_STALE_MS = 30_000;

function useHasAccessToken(): boolean {
  return useAuthStore((state) => Boolean(state.accessToken));
}

export function useFriendFeed(limit = 12) {
  const enabled = useHasAccessToken();
  return useInfiniteQuery<
    FriendFeedPage,
    ApiError,
    InfiniteData<FriendFeedPage, string | undefined>,
    ReturnType<typeof socialKeys.friendFeed>,
    string | undefined
  >({
    queryKey: socialKeys.friendFeed(limit),
    queryFn: ({ pageParam }) =>
      api.listFriendFeed({ limit, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: FEED_STALE_MS,
    enabled,
  });
}

export function useActivity(activityId: string | undefined) {
  const enabled = useHasAccessToken() && Boolean(activityId);
  return useQuery<ActivityItem, ApiError>({
    queryKey: socialKeys.activity(activityId ?? ''),
    queryFn: () => api.getActivity(activityId!),
    retry: (failureCount, error) => error.status !== 404 && failureCount < 1,
    staleTime: FEED_STALE_MS,
    enabled,
  });
}

export function useActivityComments(
  activityId: string,
  { enabled = true, limit = 20 }: { enabled?: boolean; limit?: number } = {},
) {
  const hasToken = useHasAccessToken();
  return useInfiniteQuery<
    PaginatedComments,
    ApiError,
    InfiniteData<PaginatedComments, string | undefined>,
    ReturnType<typeof socialKeys.comments>,
    string | undefined
  >({
    queryKey: socialKeys.comments(activityId),
    queryFn: ({ pageParam }) =>
      api.listActivityComments(activityId, { limit, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: FEED_STALE_MS,
    enabled: hasToken && enabled,
  });
}

type EngagementPatch = (current: ActivityEngagement) => ActivityEngagement;

function patchItem(
  item: ActivityItem,
  activityId: string,
  patch: EngagementPatch,
): ActivityItem {
  if (item.id !== activityId || !item.engagement) {
    return item;
  }
  return { ...item, engagement: patch(item.engagement) };
}

function isActivityItem(value: unknown): value is ActivityItem {
  return (
    typeof value === 'object' &&
    value !== null &&
    'activityType' in value &&
    'id' in value
  );
}

function hasActivityItems(value: unknown): value is { items: ActivityItem[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'items' in value &&
    Array.isArray((value as { items: unknown }).items)
  );
}

function patchCachedValue(
  data: unknown,
  activityId: string,
  patch: EngagementPatch,
): unknown {
  if (isActivityItem(data)) {
    return patchItem(data, activityId, patch);
  }
  if (hasActivityItems(data)) {
    return {
      ...data,
      items: data.items.map((item) =>
        isActivityItem(item) ? patchItem(item, activityId, patch) : item,
      ),
    };
  }
  if (
    typeof data === 'object' &&
    data !== null &&
    'pages' in data &&
    Array.isArray((data as { pages: unknown }).pages)
  ) {
    const infinite = data as InfiniteData<unknown>;
    return {
      ...infinite,
      pages: infinite.pages.map((page) =>
        patchCachedValue(page, activityId, patch),
      ),
    };
  }
  return data;
}

/** Applies an engagement change to every cached feed, list and detail entry. */
export function patchActivityEngagement(
  queryClient: QueryClient,
  activityId: string,
  patch: EngagementPatch,
): void {
  queryClient.setQueriesData<unknown>(
    {
      queryKey: socialKeys.all,
      predicate: (query) => query.queryKey[1] !== 'comments',
    },
    (data: unknown) =>
      data === undefined ? data : patchCachedValue(data, activityId, patch),
  );
}

function applyLike(like: boolean): EngagementPatch {
  return (current) =>
    current.likedByViewer === like
      ? current
      : {
          ...current,
          likedByViewer: like,
          likeCount: Math.max(0, current.likeCount + (like ? 1 : -1)),
        };
}

/**
 * Optimistic like toggle. A failure reverts only the like fields, as an
 * inverse patch rather than a cache snapshot, so concurrent changes such as a
 * new comment count are never overwritten by the rollback.
 */
export function useToggleActivityLike(activityId: string) {
  const queryClient = useQueryClient();
  return useMutation<LikeState, ApiError, { like: boolean }>({
    mutationFn: ({ like }) =>
      like ? api.likeActivity(activityId) : api.unlikeActivity(activityId),
    onMutate: ({ like }) => {
      patchActivityEngagement(queryClient, activityId, applyLike(like));
    },
    onError: (_error, { like }) => {
      patchActivityEngagement(queryClient, activityId, applyLike(!like));
    },
    onSuccess: (state) => {
      patchActivityEngagement(queryClient, activityId, (current) => ({
        ...current,
        likedByViewer: state.liked,
        likeCount: state.likeCount,
      }));
    },
  });
}

type CommentsData = InfiniteData<PaginatedComments, string | undefined>;

function updateComments(
  queryClient: QueryClient,
  activityId: string,
  update: (data: CommentsData) => CommentsData,
): void {
  queryClient.setQueryData<CommentsData>(
    socialKeys.comments(activityId),
    (data) => (data ? update(data) : data),
  );
}

function adjustCommentCount(
  queryClient: QueryClient,
  activityId: string,
  delta: number,
): void {
  patchActivityEngagement(queryClient, activityId, (current) => ({
    ...current,
    commentCount: Math.max(0, current.commentCount + delta),
  }));
}

export function useAddActivityComment(activityId: string) {
  const queryClient = useQueryClient();
  return useMutation<ActivityComment, ApiError, string>({
    mutationFn: (body) => api.addActivityComment(activityId, body),
    onSuccess: (comment) => {
      const cached = queryClient.getQueryData<CommentsData>(
        socialKeys.comments(activityId),
      );
      const lastPage = cached?.pages[cached.pages.length - 1];
      if (cached && lastPage && lastPage.nextCursor === null) {
        updateComments(queryClient, activityId, (data) => ({
          ...data,
          pages: data.pages.map((page, index) => ({
            ...page,
            total: page.total + 1,
            items:
              index === data.pages.length - 1
                ? [...page.items.filter((c) => c.id !== comment.id), comment]
                : page.items,
          })),
        }));
      } else {
        void queryClient.invalidateQueries({
          queryKey: socialKeys.comments(activityId),
        });
      }
      adjustCommentCount(queryClient, activityId, 1);
    },
  });
}

export function useEditActivityComment(activityId: string) {
  const queryClient = useQueryClient();
  return useMutation<
    ActivityComment,
    ApiError,
    { commentId: string; body: string }
  >({
    mutationFn: ({ commentId, body }) =>
      api.editActivityComment(activityId, commentId, body),
    onSuccess: (comment) => {
      updateComments(queryClient, activityId, (data) => ({
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          items: page.items.map((c) => (c.id === comment.id ? comment : c)),
        })),
      }));
    },
  });
}

export function useDeleteActivityComment(activityId: string) {
  const queryClient = useQueryClient();
  return useMutation<null, ApiError, string>({
    mutationFn: (commentId) => api.deleteActivityComment(activityId, commentId),
    onSuccess: (_result, commentId) => {
      updateComments(queryClient, activityId, (data) => ({
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          total: Math.max(0, page.total - 1),
          items: page.items.filter((c) => c.id !== commentId),
        })),
      }));
      adjustCommentCount(queryClient, activityId, -1);
    },
    onError: (error) => {
      if (error.status === 404) {
        void queryClient.invalidateQueries({
          queryKey: socialKeys.comments(activityId),
        });
      }
    },
  });
}
