'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';

import { api, ApiError } from '@/lib/api-client';
import type {
  ListRecommendationsParams,
  RecommendationListResponse,
} from '@/lib/recommendations';
import { useAuthStore } from '@/stores/auth-store';

export const recommendationKeys = {
  all: ['recommendations'] as const,
  forMe: (params: ListRecommendationsParams) =>
    [...recommendationKeys.all, 'for-me', params] as const,
  popular: (params: ListRecommendationsParams) =>
    [...recommendationKeys.all, 'popular', params] as const,
  discover: (params: ListRecommendationsParams) =>
    [...recommendationKeys.all, 'discover', params] as const,
  similar: (bookId: string, params: ListRecommendationsParams) =>
    [...recommendationKeys.all, 'similar', bookId, params] as const,
};

function useHasAccessToken(): boolean {
  return useAuthStore((state) => Boolean(state.accessToken));
}

export function useRecommendationsForMe(
  params: ListRecommendationsParams = {},
  options?: Omit<
    UseQueryOptions<RecommendationListResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: recommendationKeys.forMe(params),
    queryFn: () => api.recommendationsForMe(params),
    enabled,
    ...options,
  });
}

export function useRecommendationsPopular(
  params: ListRecommendationsParams = {},
  options?: Omit<
    UseQueryOptions<RecommendationListResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: recommendationKeys.popular(params),
    queryFn: () => api.recommendationsPopular(params),
    enabled,
    ...options,
  });
}

export function useRecommendationsDiscover(
  params: ListRecommendationsParams = {},
  options?: Omit<
    UseQueryOptions<RecommendationListResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: recommendationKeys.discover(params),
    queryFn: () => api.recommendationsDiscover(params),
    enabled,
    ...options,
  });
}

export function useRecommendationsSimilar(
  bookId: string | undefined,
  params: ListRecommendationsParams = {},
  options?: Omit<
    UseQueryOptions<RecommendationListResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken() && Boolean(bookId);
  return useQuery({
    queryKey: recommendationKeys.similar(bookId ?? '', params),
    queryFn: () => api.recommendationsSimilar(bookId!, params),
    enabled,
    ...options,
  });
}

export function useRefreshRecommendations() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.refreshRecommendations(),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: recommendationKeys.all }),
  });
}