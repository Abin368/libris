'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { BackToTopHost } from '@/components/back-to-top-host';
import { BookPageLoader } from '@/components/book-page-loader';
import {
  isAdminPath,
  resolvePortalRedirect,
} from '@/lib/portal-routing';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const bootstrapped = useAuthStore((state) => state.bootstrapped);
  const accessToken = useAuthStore((state) => state.accessToken);
  const role = useAuthStore((state) => state.role);
  const genresHydrated = useGenrePreferencesStore((state) => state.hydrated);
  const completedOnboarding = useGenrePreferencesStore(
    (state) => state.completedOnboarding,
  );

  const isOAuthCallback = pathname === '/oauth/callback';
  const awaitingRole = Boolean(accessToken) && role === null;
  const redirectTo =
    bootstrapped && genresHydrated && !awaitingRole
      ? resolvePortalRedirect({
          pathname,
          accessToken,
          role,
          completedOnboarding,
        })
      : null;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!bootstrapped || !genresHydrated || awaitingRole || !redirectTo) {
      return;
    }
    router.replace(redirectTo);
  }, [
    awaitingRole,
    bootstrapped,
    genresHydrated,
    redirectTo,
    router,
  ]);

  // OAuth callback owns its loading/redirect UX while finishing sign-in.
  if (isOAuthCallback) {
    return children;
  }

  // Hold the shell until session + role are known and any portal redirect has
  // been applied, so the wrong portal never flashes.
  if (
    !mounted ||
    !bootstrapped ||
    !genresHydrated ||
    awaitingRole ||
    redirectTo
  ) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <BookPageLoader
          message={
            role === 'ADMIN' || isAdminPath(pathname)
              ? 'Opening admin portal...'
              : 'Opening your bookshelf...'
          }
          size="full"
        />
      </div>
    );
  }

  return (
    <>
      {children}
      {isAdminPath(pathname) ? null : <BackToTopHost />}
    </>
  );
}
