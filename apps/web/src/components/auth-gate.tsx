'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

const PUBLIC_PATHS = new Set(['/login', '/register']);

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const bootstrapped = useAuthStore((state) => state.bootstrapped);
  const accessToken = useAuthStore((state) => state.accessToken);
  const genresHydrated = useGenrePreferencesStore((state) => state.hydrated);
  const completedOnboarding = useGenrePreferencesStore(
    (state) => state.completedOnboarding,
  );
  const isPublic = PUBLIC_PATHS.has(pathname);

  useEffect(() => {
    if (!bootstrapped || !genresHydrated) {
      return;
    }

    if (!accessToken && !isPublic) {
      router.replace('/login');
      return;
    }

    if (accessToken && isPublic) {
      router.replace(
        completedOnboarding ? '/' : '/onboarding/genres',
      );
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
    isPublic,
    pathname,
    router,
  ]);

  // Public auth screens can render immediately; protected routes wait for session.
  if (!isPublic && (!bootstrapped || !genresHydrated)) {
    return (
      <div className="flex min-h-screen items-center justify-center text-ink/70">
        Loading Libris…
      </div>
    );
  }

  return children;
}
