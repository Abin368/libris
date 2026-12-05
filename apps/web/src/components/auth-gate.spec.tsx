import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthGate } from '@/components/auth-gate';

const navigation = vi.hoisted(() => ({
  pathname: '/admin',
  replace: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  bootstrapped: true,
  accessToken: 'token' as string | null,
  role: 'ADMIN' as 'ADMIN' | 'USER' | null,
}));

const genreState = vi.hoisted(() => ({
  hydrated: true,
  completedOnboarding: false,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ replace: navigation.replace }),
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (
    selector: (state: {
      bootstrapped: boolean;
      accessToken: string | null;
      role: 'ADMIN' | 'USER' | null;
    }) => unknown,
  ) =>
    selector({
      bootstrapped: authState.bootstrapped,
      accessToken: authState.accessToken,
      role: authState.role,
    }),
}));

vi.mock('@/stores/genre-preferences-store', () => ({
  useGenrePreferencesStore: (
    selector: (state: {
      hydrated: boolean;
      completedOnboarding: boolean;
    }) => unknown,
  ) =>
    selector({
      hydrated: genreState.hydrated,
      completedOnboarding: genreState.completedOnboarding,
    }),
}));

describe('AuthGate portal separation', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    navigation.pathname = '/admin';
    navigation.replace.mockReset();
    authState.bootstrapped = true;
    authState.accessToken = 'token';
    authState.role = 'ADMIN';
    genreState.hydrated = true;
    genreState.completedOnboarding = false;
  });

  it('keeps ADMIN on /admin without onboarding redirects', () => {
    render(
      <AuthGate>
        <div>admin shell</div>
      </AuthGate>,
    );

    expect(navigation.replace).not.toHaveBeenCalled();
    expect(screen.getByText('admin shell')).toBeTruthy();
  });

  it('redirects ADMIN from / and user routes to /admin', () => {
    for (const pathname of ['/', '/library', '/discover/fantasy', '/login']) {
      navigation.replace.mockReset();
      navigation.pathname = pathname;
      cleanup();
      render(
        <AuthGate>
          <div>user shell</div>
        </AuthGate>,
      );
      expect(navigation.replace).toHaveBeenCalledWith('/admin');
      expect(screen.queryByText('user shell')).toBeNull();
    }
  });

  it('redirects USER from /admin to the user portal', () => {
    authState.role = 'USER';
    genreState.completedOnboarding = true;
    render(
      <AuthGate>
        <div>admin shell</div>
      </AuthGate>,
    );

    expect(navigation.replace).toHaveBeenCalledWith('/');
    expect(screen.queryByText('admin shell')).toBeNull();
  });

  it('still redirects incomplete USERs to genre onboarding', () => {
    authState.role = 'USER';
    navigation.pathname = '/library';
    render(
      <AuthGate>
        <div>library</div>
      </AuthGate>,
    );

    expect(navigation.replace).toHaveBeenCalledWith('/onboarding/genres');
  });

  it('redirects unauthenticated visitors from /admin to /login', () => {
    authState.accessToken = null;
    authState.role = null;
    render(
      <AuthGate>
        <div>admin</div>
      </AuthGate>,
    );

    expect(navigation.replace).toHaveBeenCalledWith('/login');
  });
});
