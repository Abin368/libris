'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';

import { api, ApiError } from '@/lib/api-client';
import type {
  ListNotificationsParams,
  PaginatedNotifications,
  UnreadCountResponse,
} from '@/lib/notifications';
import { useAuthStore } from '@/stores/auth-store';

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (params: ListNotificationsParams) =>
    [...notificationKeys.all, 'list', params] as const,
  unreadCount: () => [...notificationKeys.all, 'unread-count'] as const,
};

function useHasAccessToken(): boolean {
  return useAuthStore((state) => Boolean(state.accessToken));
}

function useInvalidateNotifications() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
    ]);
}

export function useNotifications(
  params: ListNotificationsParams = {},
  options?: Omit<
    UseQueryOptions<PaginatedNotifications, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: notificationKeys.list(params),
    queryFn: () => api.listNotifications(params),
    enabled,
    ...options,
  });
}

export function useUnreadNotificationCount(
  options?: Omit<
    UseQueryOptions<UnreadCountResponse, ApiError>,
    'queryKey' | 'queryFn'
  >,
) {
  const enabled = useHasAccessToken();
  return useQuery({
    queryKey: notificationKeys.unreadCount(),
    queryFn: () => api.notificationsUnreadCount(),
    enabled,
    ...options,
  });
}

export function useMarkNotificationRead() {
  const invalidate = useInvalidateNotifications();
  return useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onSuccess: () => invalidate(),
  });
}

export function useMarkAllNotificationsRead() {
  const invalidate = useInvalidateNotifications();
  return useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteNotification() {
  const invalidate = useInvalidateNotifications();
  return useMutation({
    mutationFn: (id: string) => api.deleteNotification(id),
    onSuccess: () => invalidate(),
  });
}
