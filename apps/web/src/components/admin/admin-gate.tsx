'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { BookPageLoader } from '@/components/book-page-loader';
import { postAuthDestination } from '@/lib/portal-routing';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

/**
 * UX gate for admin pages. Backend JWT role checks remain the security boundary.
 * AuthGate also redirects non-admins away from /admin/*; this is defence in depth.
 */
export function AdminGate({ children }: { children: React.ReactNode }) {
  const role = useAuthStore((state) => state.role);
  const router = useRouter();
  const completedOnboarding = useGenrePreferencesStore(
    (state) => state.completedOnboarding,
  );

  useEffect(() => {
    if (role !== null && role !== 'ADMIN') {
      router.replace(postAuthDestination(role, completedOnboarding));
    }
  }, [completedOnboarding, role, router]);

  if (role === 'ADMIN') {
    return children;
  }

  if (role === null) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <BookPageLoader message="Opening admin portal..." size="full" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-xl flex-col justify-center px-4 py-16">
      <div className="rounded-2xl border border-border bg-surface/90 p-8 shadow-[0_0_0_1px_rgba(255,212,0,0.08)]">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
          Restricted
        </p>
        <h1 className="mt-3 font-display text-3xl text-ink">
          Administrator access required
        </h1>
        <p className="mt-3 text-base text-secondary">
          This portal is limited to verified administrator accounts.
          Authorization is enforced by the API using your access token role.
        </p>
        <Link
          href={postAuthDestination(role, completedOnboarding)}
          className="btn-primary mt-8 inline-flex w-fit"
        >
          Return to Libris
        </Link>
      </div>
    </div>
  );
}
