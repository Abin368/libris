import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useInfiniteBookSearch } from '@/hooks/use-infinite-book-search';
import type { ProviderBook } from '@/lib/types';

const searchMock = vi.fn();

vi.mock('@/lib/api-client', () => ({
  api: {
    search: (...args: unknown[]) => searchMock(...args),
  },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 500) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'token' }),
}));

function book(id: string): ProviderBook {
  return {
    providerVolumeId: id,
    title: `Book ${id}`,
    authors: ['Author'],
    description: null,
    publisher: null,
    publishedDate: null,
    pageCount: null,
    categories: ['Mystery'],
    language: 'en',
    coverImageUrl: null,
    isbn10: null,
    isbn13: null,
  };
}

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

describe('useInfiniteBookSearch', () => {
  beforeEach(() => {
    searchMock.mockReset();
  });

  it('loads an initial batch of 12 books', async () => {
    searchMock.mockResolvedValueOnce({
      totalItems: 40,
      books: Array.from({ length: 12 }, (_, index) => book(`p0-${index}`)),
    });

    const { result } = renderHook(
      () => useInfiniteBookSearch('subject:mystery', 12),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.books).toHaveLength(12));
    expect(searchMock).toHaveBeenCalledWith('subject:mystery', 0, 12, {
      orderBy: undefined,
    });
    expect(result.current.hasNextPage).toBe(true);
  });

  it('forwards orderBy=newest for latest releases browsing', async () => {
    searchMock.mockResolvedValueOnce({
      totalItems: 12,
      books: Array.from({ length: 12 }, (_, index) => book(`n${index}`)),
    });

    const { result } = renderHook(
      () =>
        useInfiniteBookSearch('subject:fiction', 12, { orderBy: 'newest' }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.books).toHaveLength(12));
    expect(searchMock).toHaveBeenCalledWith('subject:fiction', 0, 12, {
      orderBy: 'newest',
    });
  });

  it('appends the next batch without duplicating existing books', async () => {
    searchMock
      .mockResolvedValueOnce({
        totalItems: 24,
        books: [book('a'), book('b'), book('shared')],
      })
      .mockResolvedValueOnce({
        totalItems: 24,
        books: [book('shared'), book('c'), book('d')],
      });

    const { result } = renderHook(
      () => useInfiniteBookSearch('subject:romance', 3),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.books).toHaveLength(3));

    await act(async () => {
      await result.current.fetchMore();
    });

    await waitFor(() => expect(result.current.books).toHaveLength(5));
    expect(
      result.current.books.map((item) => item.providerVolumeId),
    ).toEqual(['a', 'b', 'shared', 'c', 'd']);
    expect(searchMock).toHaveBeenNthCalledWith(2, 'subject:romance', 3, 3, {
      orderBy: undefined,
    });
  });

  it('ignores repeated fetchMore while a request is in flight or exhausted', async () => {
    let resolveSecond: ((value: unknown) => void) | undefined;
    searchMock
      .mockResolvedValueOnce({
        totalItems: 20,
        books: Array.from({ length: 12 }, (_, index) => book(`x${index}`)),
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );

    const { result } = renderHook(
      () => useInfiniteBookSearch('subject:fantasy', 12),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.books).toHaveLength(12));

    let firstFetch: Promise<void> | undefined;
    await act(async () => {
      firstFetch = result.current.fetchMore();
      await result.current.fetchMore();
    });

    expect(searchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveSecond?.({
        totalItems: 20,
        books: Array.from({ length: 8 }, (_, index) => book(`y${index}`)),
      });
      await firstFetch;
    });

    await waitFor(() => expect(result.current.hasNextPage).toBe(false));

    await act(async () => {
      await result.current.fetchMore();
    });
    expect(searchMock).toHaveBeenCalledTimes(2);
  });

  it('exposes empty results and supports retry after errors', async () => {
    searchMock.mockRejectedValueOnce(new Error('provider down'));

    const { result } = renderHook(
      () => useInfiniteBookSearch('subject:technology', 12),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));

    searchMock.mockResolvedValueOnce({ totalItems: 0, books: [] });
    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(false);
      expect(result.current.books).toHaveLength(0);
      expect(result.current.hasNextPage).toBe(false);
    });
  });

  it('resets pagination when the genre query changes', async () => {
    searchMock.mockImplementation(async (query: string) => {
      if (query === 'subject:mystery') {
        return { totalItems: 12, books: [book('mystery-1')] };
      }
      return { totalItems: 12, books: [book('romance-1')] };
    });

    const { result, rerender } = renderHook(
      ({ query }: { query: string }) => useInfiniteBookSearch(query, 12),
      {
        wrapper: createWrapper(),
        initialProps: { query: 'subject:mystery' },
      },
    );

    await waitFor(() =>
      expect(result.current.books[0]?.providerVolumeId).toBe('mystery-1'),
    );

    rerender({ query: 'subject:romance' });

    await waitFor(() =>
      expect(result.current.books[0]?.providerVolumeId).toBe('romance-1'),
    );
    expect(searchMock).toHaveBeenLastCalledWith('subject:romance', 0, 12, {
      orderBy: undefined,
    });
  });
});
