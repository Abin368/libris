'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';

import { api, ApiError } from '@/lib/api-client';
import type {
  BookReview,
  BookReviewsResponse,
  CreateReviewInput,
  ListBookReviewsParams,
  RatingSummary,
  UpdateReviewInput,
} from '@/lib/reviews';
import { useAuthStore } from '@/stores/auth-store';

export const reviewKeys = {
  all: ['reviews'] as const,
  book: (bookId: string) => [...reviewKeys.all, 'book', bookId] as const,
  bookList: (bookId: string, params: ListBookReviewsParams) =>
    [...reviewKeys.book(bookId), 'list', params] as const,
  bookSummary: (bookId: string) =>
    [...reviewKeys.book(bookId), 'summary'] as const,
  mine: (bookId: string) => [...reviewKeys.all, 'mine', bookId] as const,
  catalogForProvider: (volumeId: string) =>
    [...reviewKeys.all, 'catalog-for-provider', volumeId] as const,
};

function useHasAccessToken(): boolean {
  return useAuthStore((state) => Boolean(state.accessToken));
}

export function useBookReviews(
  bookId: string | undefined,
  params: ListBookReviewsParams = {},
  options?: Omit<
    UseQueryOptions<BookReviewsResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken() && Boolean(bookId);
  return useQuery({
    queryKey: reviewKeys.bookList(bookId ?? '', params),
    queryFn: () => api.listBookReviews(bookId!, params),
    enabled,
    ...options,
  });
}

export function useBookReviewSummary(
  bookId: string | undefined,
  options?: Omit<
    UseQueryOptions<RatingSummary, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken() && Boolean(bookId);
  return useQuery({
    queryKey: reviewKeys.bookSummary(bookId ?? ''),
    queryFn: () => api.bookReviewSummary(bookId!),
    enabled,
    ...options,
  });
}

export function useMyReview(
  bookId: string | undefined,
  options?: Omit<
    UseQueryOptions<BookReview | null, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken() && Boolean(bookId);
  return useQuery({
    queryKey: reviewKeys.mine(bookId ?? ''),
    queryFn: () => api.myReview(bookId),
    enabled,
    ...options,
  });
}

/**
 * Resolves a Google Books volume to a Libris catalog UUID via the idempotent
 * import endpoint so ratings/reviews can use the catalog book id.
 */
export function useCatalogBookIdForProvider(volumeId: string | undefined) {
  const enabled = useHasAccessToken() && Boolean(volumeId);
  return useQuery({
    queryKey: reviewKeys.catalogForProvider(volumeId ?? ''),
    enabled,
    queryFn: async () => {
      const imported = await api.importGoogleBook(volumeId!);
      return imported.book.id;
    },
    staleTime: 5 * 60_000,
  });
}

function useInvalidateBookReviews(bookId: string | undefined) {
  const queryClient = useQueryClient();
  return () => {
    if (!bookId) {
      return queryClient.invalidateQueries({ queryKey: reviewKeys.all });
    }
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: reviewKeys.book(bookId) }),
      queryClient.invalidateQueries({ queryKey: reviewKeys.mine(bookId) }),
    ]);
  };
}

export function useCreateReview(bookId: string | undefined) {
  const invalidate = useInvalidateBookReviews(bookId);
  return useMutation({
    mutationFn: (input: CreateReviewInput) => api.createReview(input),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateReview(bookId: string | undefined) {
  const invalidate = useInvalidateBookReviews(bookId);
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: UpdateReviewInput;
    }) => api.updateReview(id, input),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteReview(bookId: string | undefined) {
  const invalidate = useInvalidateBookReviews(bookId);
  return useMutation({
    mutationFn: (id: string) => api.deleteReview(id),
    onSuccess: () => invalidate(),
  });
}
