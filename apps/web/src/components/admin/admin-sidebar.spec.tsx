import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminSidebar } from '@/components/admin/admin-sidebar';

const navigation = vi.hoisted(() => ({
  pathname: '/admin/catalog/covers',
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
      logout: () => Promise<void>;
      role: 'ADMIN' | 'USER' | null;
      accessToken: string | null;
    }) => unknown,
  ) => selector({ logout: vi.fn(), role: 'ADMIN', accessToken: null }),
}));

function renderSidebar() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AdminSidebar />
    </QueryClientProvider>,
  );
}

describe('AdminSidebar', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    navigation.pathname = '/admin/catalog/covers';
    navigation.replace.mockReset();
  });

  it('renders admin navigation with active cover catalog state', () => {
    renderSidebar();

    expect(screen.getAllByRole('link', { name: /cover catalog/i }).length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByRole('link', { name: /administrators/i }).length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByRole('link', { name: /overview/i }).length).toBeGreaterThan(0);

    const active = screen
      .getAllByRole('link', { name: /cover catalog/i })
      .find((link) => link.getAttribute('aria-current') === 'page');
    expect(active?.getAttribute('href')).toBe('/admin/catalog/covers');
  });
});
