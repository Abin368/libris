'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';

import { api, ApiError } from '@/lib/api-client';
import {
  flattenInfiniteSearchPages,
  nextSearchStartIndex,
} from '@/lib/book-search';
import {
  DISCOVERY_CATEGORY_PAGE_SIZE,
  GOOGLE_BOOKS_MAX_RESULTS_PER_PAGE,
  type DiscoveryOrderBy,
  type DiscoveryRankBy,
} from '@/lib/discovery-categories';
import {
  discoverySessionStartOffset,
  getOrCreateDiscoverySession,
} from '@/lib/discovery-session';
import { useAuthStore } from '@/stores/auth-store';

export type InfiniteBookSearchOptions = {
  orderBy?: DiscoveryOrderBy;
  rankBy?: DiscoveryRankBy;
  /** Stable category id used for session-based startIndex variety. */
  categoryId?: string;
  /** When false, skip session startIndex offset (default true for rotatable shelves). */
  rotateSessionWindow?: boolean;
};

export const bookSearchKeys = {
  all: ['search'] as const,
  infinite: (
    q: string,
    pageSize: number,
    orderBy: DiscoveryOrderBy | 'default' = 'default',
    rankBy: DiscoveryRankBy | 'none' = 'none',
    sessionSeed = 'default',
    startOffset = 0,
  ) =>
    [
      ...bookSearchKeys.all,
      'infinite',
      q,
      pageSize,
      orderBy,
      rankBy,
      sessionSeed,
      startOffset,
    ] as const,
};

export function useInfiniteBookSearch(
  query: string | undefined,
  pageSize = DISCOVERY_CATEGORY_PAGE_SIZE,
  options: InfiniteBookSearchOptions = {},
) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const trimmed = query?.trim() ?? '';
  const enabled = Boolean(accessToken) && trimmed.length > 0;
  const clampedPageSize = Math.min(
    Math.max(1, pageSize),
    GOOGLE_BOOKS_MAX_RESULTS_PER_PAGE,
  );
  const orderBy = options.orderBy;
  const rankBy = options.rankBy ?? 'none';
  const fetchLockRef = useRef(false);
  const session = getOrCreateDiscoverySession();
  const rotateWindow = options.rotateSessionWindow !== false;
  const startOffset =
    rotateWindow && options.categoryId
      ? discoverySessionStartOffset(session.seed, options.categoryId)
      : 0;

  const result = useInfiniteQuery({
    queryKey: bookSearchKeys.infinite(
      trimmed,
      clampedPageSize,
      orderBy ?? 'default',
      rankBy,
      session.seed,
      startOffset,
    ),
    enabled,
    initialPageParam: startOffset,
    queryFn: ({ pageParam }) =>
      api.search(trimmed, pageParam, clampedPageSize, {
        orderBy,
      }),
    getNextPageParam: (lastPage, _pages, lastPageParam) =>
      nextSearchStartIndex(lastPage, lastPageParam, clampedPageSize),
    // Manual Retry on the category page; avoid silent background retries.
    retry: false,
  });

  const books = useMemo(
    () =>
      flattenInfiniteSearchPages(result.data?.pages, {
        rankBy:
          rankBy === 'popularity'
            ? 'popularity'
            : rankBy === 'newest'
              ? 'newest'
              : 'none',
      }),
    [result.data?.pages, rankBy],
  );

  const totalItems = result.data?.pages[0]?.totalItems ?? 0;
  const isFetchingMore = result.isFetchingNextPage;
  const canFetchMore = Boolean(result.hasNextPage) && !isFetchingMore;
  const isInitialLoading = result.isLoading;
  const isError = result.isError;
  const error = result.error as ApiError | Error | null;

  return {
    books,
    totalItems,
    isInitialLoading,
    isFetchingMore,
    canFetchMore,
    hasNextPage: Boolean(result.hasNextPage),
    isError,
    error,
    fetchMore: async () => {
      if (
        !result.hasNextPage ||
        result.isFetchingNextPage ||
        fetchLockRef.current
      ) {
        return;
      }
      fetchLockRef.current = true;
      try {
        await result.fetchNextPage();
      } finally {
        fetchLockRef.current = false;
      }
    },
    refetch: () => result.refetch(),
    query: result,
  };
}
