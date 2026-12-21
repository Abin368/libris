import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SiteHeader } from '@/components/site-header';

const authState = vi.hoisted(() => ({
  role: 'USER' as 'ADMIN' | 'USER' | null,
  accessToken: 'token' as string | null,
  logout: vi.fn(),
}));

const navigation = vi.hoisted(() => ({
  pathname: '/feed',
  replace: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ replace: navigation.replace }),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (
    selector: (state: {
      role: 'ADMIN' | 'USER' | null;
      accessToken: string | null;
      logout: () => Promise<void>;
    }) => unknown,
  ) =>
    selector({
      role: authState.role,
      accessToken: authState.accessToken,
      logout: authState.logout,
    }),
}));

vi.mock('@/hooks/use-notifications', () => ({
  useUnreadNotificationCount: () => ({
    data: { count: 4 },
  }),
}));

function renderHeader() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SiteHeader />
    </QueryClientProvider>,
  );
}

describe('SiteHeader', () => {
  beforeEach(() => {
    authState.role = 'USER';
    authState.accessToken = 'token';
    authState.logout.mockReset();
    navigation.pathname = '/feed';
    navigation.replace.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders icon-only navigation with accessible names and tooltips', () => {
    renderHeader();

    expect(screen.getByRole('link', { name: 'Libris' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'For You' }).getAttribute('data-tooltip'),
    ).toBe('For You');
    expect(
      screen.getByRole('link', { name: 'Feed' }).getAttribute('data-tooltip'),
    ).toBe('Feed');
    expect(
      screen.getByRole('link', { name: 'Friends' }).getAttribute('href'),
    ).toBe('/friends');
    expect(
      screen
        .getByRole('link', { name: 'Notifications' })
        .getAttribute('data-tooltip'),
    ).toBe('Notifications');
    expect(
      screen
        .getByRole('link', { name: 'My Library' })
        .getAttribute('data-tooltip'),
    ).toBe('My Library');
    const profile = screen.getByRole('link', { name: 'Profile' });
    expect(profile.getAttribute('href')).toBe('/profile');
    expect(profile.getAttribute('data-tooltip')).toBe('Profile');
    expect(
      screen
        .getByRole('link', { name: 'Interests' })
        .getAttribute('data-tooltip'),
    ).toBe('Interests');
    expect(screen.queryByRole('link', { name: 'Cover Admin' })).toBeNull();
  });

  it('marks the active route and preserves the unread badge', () => {
    renderHeader();

    const feed = screen.getByRole('link', { name: 'Feed' });
    expect(feed.getAttribute('aria-current')).toBe('page');
    expect(feed.className).toContain('nav-icon-link-active');
    expect(screen.getByLabelText('4 unread')).toBeTruthy();
  });

  it('keeps admin navigation out of the user header for ADMIN users', () => {
    authState.role = 'ADMIN';
    renderHeader();

    expect(screen.queryByRole('link', { name: 'Cover Admin' })).toBeNull();
    expect(screen.queryByRole('link', { name: /admin/i })).toBeNull();
  });
});
