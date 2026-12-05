'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { BackToTopHost } from '@/components/back-to-top-host';
import { BookPageLoader } from '@/components/book-page-loader';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

const PUBLIC_AUTH_PATHS = new Set([
  '/login',
  '/register',
  '/forgot-password',
  '/oauth/callback',
]);

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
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
    setMounted(true);
  }, []);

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
  // `mounted` keeps SSR and the first client paint on the same loader tree so
  // persisted client auth state cannot hydrate against a mismatched shell.
  if (isPublicAuthPath) {
    return children;
  }

  if (!mounted || !bootstrapped || !genresHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <BookPageLoader message="Opening your bookshelf..." size="full" />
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
