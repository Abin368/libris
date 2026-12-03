'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';

import { useUnreadNotificationCount } from '@/hooks/use-notifications';
import { useAuthStore } from '@/stores/auth-store';

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  showUnreadBadge?: boolean;
}> = [
  { href: '/recommendations', label: 'For you' },
  { href: '/feed', label: 'Feed' },
  { href: '/notifications', label: 'Notifications', showUnreadBadge: true },
  { href: '/library', label: 'My Library' },
  { href: '/onboarding/genres', label: 'Interests' },
];

export function SiteHeader({
  greeting,
}: {
  greeting?: string | null;
}) {
  const logout = useAuthStore((state) => state.logout);
  const role = useAuthStore((state) => state.role);
  const router = useRouter();
  const pathname = usePathname();
  const unreadQuery = useUnreadNotificationCount();
  const unreadCount = unreadQuery.data?.count ?? 0;
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = role === 'ADMIN';

  async function handleLogout() {
    await logout();
    router.replace('/');
  }

  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-5">
      <div className="min-w-0">
        <Link
          href="/"
          className="font-display text-4xl tracking-tight text-ink sm:text-5xl"
        >
          Libris
        </Link>
        {greeting ? (
          <p className="mt-2 text-base text-secondary">{greeting}</p>
        ) : null}
      </div>

      <button
        type="button"
        className="btn-ghost lg:hidden"
        aria-expanded={menuOpen}
        aria-controls="app-nav"
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? 'Close' : 'Menu'}
      </button>

      <nav
        id="app-nav"
        className={`${
          menuOpen ? 'flex' : 'hidden'
        } w-full flex-col items-stretch gap-2 lg:flex lg:w-auto lg:flex-row lg:items-center lg:gap-4`}
        aria-label="App"
      >
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-link ${active ? 'nav-link-active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
              {item.showUnreadBadge && unreadCount > 0 ? (
                <span
                  aria-label={`${unreadCount} unread`}
                  className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-md bg-accent px-1.5 py-0.5 text-xs font-semibold text-canvas"
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              ) : null}
            </Link>
          );
        })}
        {isAdmin ? (
          <Link
            href="/admin/book-covers"
            className={`nav-link ${
              pathname.startsWith('/admin/book-covers') ? 'nav-link-active' : ''
            }`}
            onClick={() => setMenuOpen(false)}
          >
            Cover admin
          </Link>
        ) : null}
        <button
          type="button"
          className="btn-ghost mt-1 lg:mt-0"
          onClick={() => void handleLogout()}
        >
          Sign out
        </button>
      </nav>
    </header>
  );
}
