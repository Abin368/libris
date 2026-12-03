'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';

import { api, ApiError } from '@/lib/api-client';
import type {
  LibraryCountsResponse,
  LibraryEntry,
  LibraryListResponse,
  ListLibraryParams,
  ReadingStatus,
} from '@/lib/library';
import { useAuthStore } from '@/stores/auth-store';

export const libraryKeys = {
  all: ['library'] as const,
  lists: () => [...libraryKeys.all, 'list'] as const,
  list: (params: ListLibraryParams) =>
    [...libraryKeys.lists(), params] as const,
  counts: () => [...libraryKeys.all, 'counts'] as const,
  entry: (id: string) => [...libraryKeys.all, 'entry', id] as const,
  byBookId: (bookId: string) =>
    [...libraryKeys.all, 'byBookId', bookId] as const,
  providerVolumeIds: () =>
    [...libraryKeys.all, 'providerVolumeIds'] as const,
};

function useHasAccessToken(): boolean {
  return useAuthStore((state) => Boolean(state.accessToken));
}

export function useLibraryList(
  params: ListLibraryParams = {},
  options?: Omit<
    UseQueryOptions<LibraryListResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: libraryKeys.list(params),
    queryFn: () => api.listLibrary(params),
    enabled,
    ...options,
  });
}

export function useLibraryCounts(
  options?: Omit<
    UseQueryOptions<LibraryCountsResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: libraryKeys.counts(),
    queryFn: () => api.libraryCounts(),
    enabled,
    ...options,
  });
}

/**
 * Builds a Set of Google Books volume IDs currently in the user's library.
 * Used by discovery cards to show the checked “in library” state without
 * creating duplicate entries. Cached; invalidated with other library queries.
 */
export function useLibraryProviderVolumeIdSet() {
  const enabled = useHasAccessToken();

  return useQuery({
    queryKey: libraryKeys.providerVolumeIds(),
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Set<string>> => {
      const pageSize = 100;
      let offset = 0;
      let total = Number.POSITIVE_INFINITY;
      const bookIds: string[] = [];
      const seenBookIds = new Set<string>();

      while (offset < total) {
        const page = await api.listLibrary({
          limit: pageSize,
          offset,
        });
        total = page.total;
        for (const item of page.items) {
          if (!seenBookIds.has(item.bookId)) {
            seenBookIds.add(item.bookId);
            bookIds.push(item.bookId);
          }
        }
        if (page.items.length === 0) {
          break;
        }
        offset += page.items.length;
      }

      const volumes = new Set<string>();
      const chunkSize = 8;
      for (let index = 0; index < bookIds.length; index += chunkSize) {
        const chunk = bookIds.slice(index, index + chunkSize);
        const books = await Promise.all(
          chunk.map((bookId) =>
            api.storedBook(bookId).catch(() => null),
          ),
        );
        for (const book of books) {
          if (book?.providerVolumeId) {
            volumes.add(book.providerVolumeId);
          }
        }
      }
      return volumes;
    },
  });
}

/**
 * Finds whether a catalog book is already in the user's library by scanning
 * pages until found or exhausted. Cached via React Query; fine for detail pages.
 */
export function useLibraryEntryForBook(bookId: string | undefined) {
  const enabled = useHasAccessToken() && Boolean(bookId);

  return useQuery({
    queryKey: libraryKeys.byBookId(bookId ?? ''),
    enabled,
    queryFn: async (): Promise<LibraryEntry | null> => {
      if (!bookId) {
        return null;
      }
      const pageSize = 100;
      let offset = 0;
      let total = Number.POSITIVE_INFINITY;

      while (offset < total) {
        const page = await api.listLibrary({
          limit: pageSize,
          offset,
        });
        total = page.total;
        const match = page.items.find((item) => item.bookId === bookId);
        if (match) {
          return match;
        }
        if (page.items.length === 0) {
          break;
        }
        offset += page.items.length;
      }
      return null;
    },
  });
}

function useInvalidateLibrary() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: libraryKeys.all });
}

export function useAddToLibrary() {
  const invalidate = useInvalidateLibrary();
  return useMutation({
    mutationFn: (bookId: string) => api.addToLibrary({ bookId }),
    onSuccess: () => invalidate(),
  });
}

export function useSaveProviderBookToLibrary() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateLibrary();
  return useMutation({
    mutationFn: (volumeId: string) => api.saveProviderBookToLibrary(volumeId),
    onSuccess: (_result, volumeId) => {
      queryClient.setQueryData(
        libraryKeys.providerVolumeIds(),
        (previous: Set<string> | undefined) => {
          const next = new Set(previous ?? []);
          next.add(volumeId);
          return next;
        },
      );
      invalidate();
    },
  });
}

export function useUpdateLibraryStatus() {
  const invalidate = useInvalidateLibrary();
  return useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: ReadingStatus;
    }) => api.updateLibraryStatus(id, status),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateLibraryProgress() {
  const invalidate = useInvalidateLibrary();
  return useMutation({
    mutationFn: ({
      id,
      currentPage,
    }: {
      id: string;
      currentPage: number;
    }) => api.updateLibraryProgress(id, currentPage),
    onSuccess: () => invalidate(),
  });
}

export function useRemoveLibraryEntry() {
  const invalidate = useInvalidateLibrary();
  return useMutation({
    mutationFn: (id: string) => api.removeLibraryEntry(id),
    onSuccess: () => invalidate(),
  });
}
