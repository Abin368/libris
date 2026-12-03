'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { useAuthStore } from '@/stores/auth-store';

export function SiteHeader({
  greeting,
}: {
  greeting?: string | null;
}) {
  const logout = useAuthStore((state) => state.logout);
  const router = useRouter();

  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <Link href="/" className="font-display text-4xl tracking-tight text-ink">
          Libris
        </Link>
        {greeting ? (
          <p className="mt-1 text-sm text-ink/65">{greeting}</p>
        ) : null}
      </div>
      <nav className="flex items-center gap-3 text-sm">
        <Link
          href="/recommendations"
          className="text-ink/70 underline-offset-4 hover:underline"
        >
          For you
        </Link>
        <Link
          href="/feed"
          className="text-ink/70 underline-offset-4 hover:underline"
        >
          Feed
        </Link>
        <Link
          href="/library"
          className="text-ink/70 underline-offset-4 hover:underline"
        >
          My Library
        </Link>
        <Link
          href="/onboarding/genres"
          className="text-ink/70 underline-offset-4 hover:underline"
        >
          Interests
        </Link>
        <button
          type="button"
          className="rounded-md border border-ink/15 px-3 py-1.5 text-ink/80 transition hover:border-ink/30"
          onClick={async () => {
            await logout();
            router.replace('/login');
          }}
        >
          Sign out
        </button>
      </nav>
    </header>
  );
}
