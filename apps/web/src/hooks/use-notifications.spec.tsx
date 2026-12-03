import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  notificationKeys,
  useMarkNotificationRead,
  useUnreadNotificationCount,
} from '@/hooks/use-notifications';

const apiMocks = vi.hoisted(() => ({
  notificationsUnreadCount: vi.fn(),
  markNotificationRead: vi.fn(),
}));

vi.mock('@/lib/api-client', () => ({
  api: {
    notificationsUnreadCount: apiMocks.notificationsUnreadCount,
    markNotificationRead: apiMocks.markNotificationRead,
    listNotifications: vi.fn(),
    markAllNotificationsRead: vi.fn(),
    deleteNotification: vi.fn(),
  },
  ApiError: class ApiError extends Error {},
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { accessToken: string | null }) => unknown) =>
    selector({ accessToken: 'token' }),
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    queryClient,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  };
}

describe('use-notifications', () => {
  beforeEach(() => {
    apiMocks.notificationsUnreadCount.mockReset();
    apiMocks.markNotificationRead.mockReset();
  });

  it('loads unread count', async () => {
    apiMocks.notificationsUnreadCount.mockResolvedValue({ count: 3 });
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useUnreadNotificationCount(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ count: 3 });
  });

  it('invalidates notification queries after mark read', async () => {
    apiMocks.markNotificationRead.mockResolvedValue({
      id: 'n1',
      readAt: '2026-01-01T00:00:00.000Z',
    });
    const { wrapper, queryClient } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useMarkNotificationRead(), {
      wrapper,
    });
    await result.current.mutateAsync('n1');

    expect(apiMocks.markNotificationRead).toHaveBeenCalledWith('n1');
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: notificationKeys.all,
    });
  });
});
