'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';

import { api, ApiError } from '@/lib/api-client';
import type {
  ActivityItem,
  FollowCounts,
  ListSocialParams,
  MyFollowingResponse,
  PaginatedActivities,
  PaginatedFollowList,
} from '@/lib/social';
import type { PublicProfileResponse } from '@/lib/types';
import { useAuthStore } from '@/stores/auth-store';

export const socialKeys = {
  all: ['social'] as const,
  feed: (params: ListSocialParams) =>
    [...socialKeys.all, 'feed', params] as const,
  friendFeed: (limit: number) =>
    [...socialKeys.all, 'friend-feed', { limit }] as const,
  activity: (activityId: string) =>
    [...socialKeys.all, 'activity', activityId] as const,
  comments: (activityId: string) =>
    [...socialKeys.all, 'comments', activityId] as const,
  userActivities: (userId: string, params: ListSocialParams) =>
    [...socialKeys.all, 'activities', userId, params] as const,
  followers: (userId: string, params: ListSocialParams) =>
    [...socialKeys.all, 'followers', userId, params] as const,
  following: (userId: string, params: ListSocialParams) =>
    [...socialKeys.all, 'following', userId, params] as const,
  myFollowing: () => [...socialKeys.all, 'my-following'] as const,
  myFollowCounts: () => [...socialKeys.all, 'my-follow-counts'] as const,
  profile: (userId: string) => [...socialKeys.all, 'profile', userId] as const,
};

function useHasAccessToken(): boolean {
  return useAuthStore((state) => Boolean(state.accessToken));
}

export function useFeed(
  params: ListSocialParams = {},
  options?: Omit<
    UseQueryOptions<PaginatedActivities, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: socialKeys.feed(params),
    queryFn: () => api.listFeed(params),
    enabled,
    ...options,
  });
}

export function useUserActivities(
  userId: string | undefined,
  params: ListSocialParams = {},
  options?: Omit<
    UseQueryOptions<PaginatedActivities, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken() && Boolean(userId);
  return useQuery({
    queryKey: socialKeys.userActivities(userId ?? '', params),
    queryFn: () => api.listUserActivities(userId!, params),
    enabled,
    ...options,
  });
}

export function useFollowers(
  userId: string | undefined,
  params: ListSocialParams = {},
  options?: Omit<
    UseQueryOptions<PaginatedFollowList, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken() && Boolean(userId);
  return useQuery({
    queryKey: socialKeys.followers(userId ?? '', params),
    queryFn: () => api.listFollowers(userId!, params),
    enabled,
    ...options,
  });
}

export function useFollowing(
  userId: string | undefined,
  params: ListSocialParams = {},
  options?: Omit<
    UseQueryOptions<PaginatedFollowList, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken() && Boolean(userId);
  return useQuery({
    queryKey: socialKeys.following(userId ?? '', params),
    queryFn: () => api.listFollowing(userId!, params),
    enabled,
    ...options,
  });
}

export function useMyFollowing(
  options?: Omit<
    UseQueryOptions<MyFollowingResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: socialKeys.myFollowing(),
    queryFn: () => api.myFollowing(),
    enabled,
    ...options,
  });
}

export function useMyFollowCounts(
  options?: Omit<
    UseQueryOptions<FollowCounts, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: socialKeys.myFollowCounts(),
    queryFn: () => api.myFollowCounts(),
    enabled,
    ...options,
  });
}

export function useUserProfile(
  userId: string | undefined,
  options?: Omit<
    UseQueryOptions<PublicProfileResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken() && Boolean(userId);
  return useQuery({
    queryKey: socialKeys.profile(userId ?? ''),
    queryFn: () => api.getUserProfile(userId!),
    enabled,
    ...options,
  });
}

function useInvalidateSocial(targetUserId?: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: socialKeys.all }),
      targetUserId
        ? queryClient.invalidateQueries({
            queryKey: socialKeys.followers(targetUserId, {}),
          })
        : Promise.resolve(),
    ]);
}

export function useFollowUser(targetUserId: string | undefined) {
  const invalidate = useInvalidateSocial(targetUserId);
  return useMutation({
    mutationFn: (userId: string) => api.followUser(userId),
    onSuccess: () => invalidate(),
  });
}

export function useUnfollowUser(targetUserId: string | undefined) {
  const invalidate = useInvalidateSocial(targetUserId);
  return useMutation({
    mutationFn: (userId: string) => api.unfollowUser(userId),
    onSuccess: () => invalidate(),
  });
}

export function isFollowingUser(
  myFollowing: MyFollowingResponse | undefined,
  userId: string,
): boolean {
  return (
    myFollowing?.following.some((actor) => actor.id === userId) ?? false
  );
}

export type { ActivityItem };