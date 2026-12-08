import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AdminNotificationsPage from '@/app/admin/notifications/page';

const apiMocks = {
  listNotifications: vi.fn(),
  notificationsUnreadCount: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  deleteNotification: vi.fn(),
};

const authState = {
  role: 'ADMIN' as 'ADMIN' | 'USER' | null,
  accessToken: 'token',
};

vi.mock('@/lib/api-client', () => ({
  api: {
    listNotifications: (...args: unknown[]) =>
      apiMocks.listNotifications(...args),
    notificationsUnreadCount: (...args: unknown[]) =>
      apiMocks.notificationsUnreadCount(...args),
    markNotificationRead: (...args: unknown[]) =>
      apiMocks.markNotificationRead(...args),
    markAllNotificationsRead: (...args: unknown[]) =>
      apiMocks.markAllNotificationsRead(...args),
    deleteNotification: (...args: unknown[]) =>
      apiMocks.deleteNotification(...args),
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
  useAuthStore: (
    selector: (state: {
      role: 'ADMIN' | 'USER' | null;
      accessToken: string | null;
    }) => unknown,
  ) => selector(authState),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    onClick?: () => void;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
});

describe('AdminNotificationsPage', () => {
  beforeEach(() => {
    authState.role = 'ADMIN';
    authState.accessToken = 'token';
    apiMocks.listNotifications.mockReset();
    apiMocks.notificationsUnreadCount.mockReset();
    apiMocks.markNotificationRead.mockReset();
    apiMocks.markAllNotificationsRead.mockReset();
    apiMocks.deleteNotification.mockReset();

    apiMocks.notificationsUnreadCount.mockResolvedValue({ count: 1 });
    apiMocks.listNotifications.mockResolvedValue({
      items: [
        {
          id: 'n1',
          type: 'COVER_ISSUE_REPORTED',
          actorId: 'user-1',
          resourceType: 'COVER_REPORT',
          resourceId: 'report-1',
          title: 'Cover report',
          message: 'Incorrect cover on Dune',
          readAt: null,
          createdAt: '2026-12-05T12:00:00.000Z',
          eventId: 'evt-1',
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    apiMocks.markNotificationRead.mockResolvedValue({});
    apiMocks.markAllNotificationsRead.mockResolvedValue({ updated: 1 });
  });

  function renderPage() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={client}>
        <AdminNotificationsPage />
      </QueryClientProvider>,
    );
  }

  it('lists cover-report notifications with an admin deep link', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Cover report')).toBeTruthy();
    const open = await screen.findByRole('link', { name: 'Open' });
    expect(open.getAttribute('href')).toBe(
      '/admin/catalog/covers?reportId=report-1',
    );

    await user.click(screen.getByRole('button', { name: 'Mark all read' }));
    expect(apiMocks.markAllNotificationsRead).toHaveBeenCalled();
  });
});
