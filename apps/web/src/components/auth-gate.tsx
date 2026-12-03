'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { BackToTopHost } from '@/components/back-to-top-host';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

const PUBLIC_AUTH_PATHS = new Set(['/login', '/register']);

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const bootstrapped = useAuthStore((state) => state.bootstrapped);
  const accessToken = useAuthStore((state) => state.accessToken);
  const genresHydrated = useGenrePreferencesStore((state) => state.hydrated);
  const completedOnboarding = useGenrePreferencesStore(
    (state) => state.completedOnboarding,
  );
  const isPublicAuthPath = PUBLIC_AUTH_PATHS.has(pathname);
  const isLandingPath = pathname === '/';
  const isPublicPath = isPublicAuthPath || isLandingPath;

  useEffect(() => {
    if (!bootstrapped || !genresHydrated) {
      return;
    }

    if (!accessToken && !isPublicPath) {
      router.replace('/login');
      return;
    }

    if (accessToken && isPublicAuthPath) {
      router.replace(completedOnboarding ? '/' : '/onboarding/genres');
      return;
    }

    if (
      accessToken &&
      !completedOnboarding &&
      pathname !== '/onboarding/genres'
    ) {
      router.replace('/onboarding/genres');
    }
  }, [
    accessToken,
    bootstrapped,
    completedOnboarding,
    genresHydrated,
    isPublicAuthPath,
    isPublicPath,
    pathname,
    router,
  ]);

  // Login/register can render immediately; landing and protected routes wait
  // for session bootstrap so authenticated users are not flashed the marketing page.
  if (isPublicAuthPath) {
    return children;
  }

  if (!bootstrapped || !genresHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center text-lg text-secondary">
        Loading Libris…
      </div>
    );
  }

  return (
    <>
      {children}
      <BackToTopHost />
    </>
  );
}
