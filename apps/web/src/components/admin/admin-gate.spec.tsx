import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminGate } from '@/components/admin/admin-gate';

const authState = vi.hoisted(() => ({
  role: 'ADMIN' as 'ADMIN' | 'USER' | null,
}));

const navigation = vi.hoisted(() => ({
  replace: vi.fn(),
}));

const genreState = vi.hoisted(() => ({
  completedOnboarding: true,
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { role: 'ADMIN' | 'USER' | null }) => unknown) =>
    selector(authState),
}));

vi.mock('@/stores/genre-preferences-store', () => ({
  useGenrePreferencesStore: (
    selector: (state: { completedOnboarding: boolean }) => unknown,
  ) => selector(genreState),
}));

vi.mock('next/navigation', () => ({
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

describe('AdminGate', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    authState.role = 'ADMIN';
    genreState.completedOnboarding = true;
    navigation.replace.mockReset();
  });

  it('renders children for ADMIN users', () => {
    render(
      <AdminGate>
        <div>Admin content</div>
      </AdminGate>,
    );

    expect(screen.getByText('Admin content')).toBeTruthy();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('denies USER accounts and redirects to the user portal', () => {
    authState.role = 'USER';
    render(
      <AdminGate>
        <div>Admin content</div>
      </AdminGate>,
    );

    expect(screen.queryByText('Admin content')).toBeNull();
    expect(
      screen.getByText(/administrator access required/i),
    ).toBeTruthy();
    expect(navigation.replace).toHaveBeenCalledWith('/');
  });
});
