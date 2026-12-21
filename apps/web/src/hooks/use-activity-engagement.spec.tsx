import {
  QueryClient,
  QueryClientProvider,
  type InfiniteData,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  useAddActivityComment,
  useDeleteActivityComment,
  useFriendFeed,
  useToggleActivityLike,
} from '@/hooks/use-activity-engagement';
import { socialKeys } from '@/hooks/use-social';
import { ApiError } from '@/lib/api-client';
import type {
  ActivityComment,
  ActivityItem,
  FriendFeedPage,
  PaginatedActivities,
  PaginatedComments,
} from '@/lib/social';

const apiMock = vi.hoisted(() => ({
  listFriendFeed: vi.fn(),
  likeActivity: vi.fn(),
  unlikeActivity: vi.fn(),
  addActivityComment: vi.fn(),
  deleteActivityComment: vi.fn(),
}));

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  api: apiMock,
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { accessToken: string | null }) => unknown) =>
    selector({ accessToken: 'token' }),
}));

const activity: ActivityItem = {
  id: 'a1',
  activityType: 'READING_STARTED',
  occurredAt: '2026-12-01T00:00:00.000Z',
  actor: { id: 'u2', displayName: 'Ada', avatarUrl: null, librisId: 'LB-1' },
  book: null,
  metadata: {},
  reviewId: null,
  libraryEntryId: 'e1',
  engagement: {
    likeCount: 2,
    commentCount: 1,
    likedByViewer: false,
    canInteract: true,
  },
};

const comment: ActivityComment = {
  id: 'c2',
  activityId: 'a1',
  author: { id: 'u1', displayName: 'Me', avatarUrl: null },
  body: 'Nice',
  createdAt: '2026-12-02T00:00:00.000Z',
  editedAt: null,
  canEdit: true,
  canDelete: true,
};

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const feedKey = socialKeys.friendFeed(12);
  const legacyKey = socialKeys.feed({ limit: 12, offset: 0 });
  queryClient.setQueryData<InfiniteData<FriendFeedPage, string | undefined>>(
    feedKey,
    {
      pages: [{ items: [activity], nextCursor: null }],
      pageParams: [undefined],
    },
  );
  queryClient.setQueryData<PaginatedActivities>(legacyKey, {
    items: [activity],
    total: 1,
    limit: 12,
    offset: 0,
  });
  queryClient.setQueryData(socialKeys.activity('a1'), activity);
  return { queryClient, wrapper, feedKey, legacyKey };
}

function feedEngagement(queryClient: QueryClient) {
  return queryClient.getQueryData<
    InfiniteData<FriendFeedPage, string | undefined>
  >(socialKeys.friendFeed(12))!.pages[0]!.items[0]!.engagement!;
}

describe('use-activity-engagement', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
  });

  it('pages the friend feed by cursor', async () => {
    const { wrapper } = setup();
    apiMock.listFriendFeed
      .mockResolvedValueOnce({ items: [activity], nextCursor: 'next' })
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    const { result } = renderHook(() => useFriendFeed(5), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);
    await act(() => result.current.fetchNextPage());

    expect(apiMock.listFriendFeed).toHaveBeenNthCalledWith(1, {
      limit: 5,
      cursor: undefined,
    });
    expect(apiMock.listFriendFeed).toHaveBeenNthCalledWith(2, {
      limit: 5,
      cursor: 'next',
    });
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
  });

  it('optimistically likes across every cached copy, then applies server counts', async () => {
    const { queryClient, wrapper, legacyKey } = setup();
    let resolveLike!: (value: unknown) => void;
    apiMock.likeActivity.mockReturnValue(
      new Promise((resolve) => {
        resolveLike = resolve;
      }),
    );
    const { result } = renderHook(() => useToggleActivityLike('a1'), {
      wrapper,
    });

    act(() => result.current.mutate({ like: true }));
    await waitFor(() =>
      expect(feedEngagement(queryClient)).toMatchObject({
        likeCount: 3,
        likedByViewer: true,
      }),
    );
    expect(
      queryClient.getQueryData<PaginatedActivities>(legacyKey)!.items[0]!
        .engagement!.likeCount,
    ).toBe(3);
    expect(
      queryClient.getQueryData<ActivityItem>(socialKeys.activity('a1'))!
        .engagement!.likedByViewer,
    ).toBe(true);

    await act(async () => {
      resolveLike({ activityId: 'a1', liked: true, likeCount: 7 });
    });
    await waitFor(() => expect(feedEngagement(queryClient).likeCount).toBe(7));
  });

  it('rolls back an optimistic like when the request fails', async () => {
    const { queryClient, wrapper } = setup();
    apiMock.likeActivity.mockRejectedValue(new ApiError(404, 'gone', null));
    const { result } = renderHook(() => useToggleActivityLike('a1'), {
      wrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({ like: true }).catch(() => undefined);
    });

    expect(feedEngagement(queryClient)).toMatchObject({
      likeCount: 2,
      likedByViewer: false,
    });
  });

  it('keeps a concurrent comment-count update when a pending like fails', async () => {
    const { queryClient, wrapper, legacyKey } = setup();
    let rejectLike!: (error: unknown) => void;
    apiMock.likeActivity.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectLike = reject;
      }),
    );
    apiMock.addActivityComment.mockResolvedValue(comment);

    const like = renderHook(() => useToggleActivityLike('a1'), { wrapper });
    const add = renderHook(() => useAddActivityComment('a1'), { wrapper });

    act(() => like.result.current.mutate({ like: true }));
    await waitFor(() =>
      expect(feedEngagement(queryClient).likedByViewer).toBe(true),
    );

    await act(() => add.result.current.mutateAsync('Nice'));
    expect(feedEngagement(queryClient).commentCount).toBe(2);

    await act(async () => {
      rejectLike(new ApiError(500, 'boom', null));
    });

    await waitFor(() =>
      expect(feedEngagement(queryClient)).toEqual({
        likeCount: 2,
        commentCount: 2,
        likedByViewer: false,
        canInteract: true,
      }),
    );
    expect(
      queryClient.getQueryData<PaginatedActivities>(legacyKey)!.items[0]!
        .engagement!.commentCount,
    ).toBe(2);
  });

  it('leaves items without engagement (non-friends) untouched', async () => {
    const { queryClient, wrapper } = setup();
    const hidden: ActivityItem = { ...activity, id: 'a2', engagement: null };
    queryClient.setQueryData(socialKeys.activity('a2'), hidden);
    apiMock.likeActivity.mockRejectedValue(new ApiError(404, 'gone', null));

    const { result } = renderHook(() => useToggleActivityLike('a2'), {
      wrapper,
    });
    await act(async () => {
      await result.current.mutateAsync({ like: true }).catch(() => undefined);
    });

    expect(
      queryClient.getQueryData<ActivityItem>(socialKeys.activity('a2'))!
        .engagement,
    ).toBeNull();
  });

  it('appends new comments and keeps comment counts in sync', async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData<InfiniteData<PaginatedComments, string | undefined>>(
      socialKeys.comments('a1'),
      {
        pages: [
          {
            items: [{ ...comment, id: 'c1', canEdit: false }],
            total: 1,
            nextCursor: null,
          },
        ],
        pageParams: [undefined],
      },
    );
    apiMock.addActivityComment.mockResolvedValue(comment);
    apiMock.deleteActivityComment.mockResolvedValue(null);

    const add = renderHook(() => useAddActivityComment('a1'), { wrapper });
    await act(() => add.result.current.mutateAsync('Nice'));

    const comments = () =>
      queryClient.getQueryData<
        InfiniteData<PaginatedComments, string | undefined>
      >(socialKeys.comments('a1'))!.pages[0]!;
    expect(comments().items.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(feedEngagement(queryClient).commentCount).toBe(2);

    const remove = renderHook(() => useDeleteActivityComment('a1'), {
      wrapper,
    });
    await act(() => remove.result.current.mutateAsync('c2'));

    expect(comments().items.map((c) => c.id)).toEqual(['c1']);
    expect(feedEngagement(queryClient).commentCount).toBe(1);
  });
});
