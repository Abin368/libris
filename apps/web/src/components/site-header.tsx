'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  Library,
  Menu,
  Newspaper,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { useUnreadNotificationCount } from '@/hooks/use-notifications';
import { useAuthStore } from '@/stores/auth-store';

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: LucideIcon;
  showUnreadBadge?: boolean;
}> = [
  { href: '/recommendations', label: 'For You', icon: Sparkles },
  { href: '/feed', label: 'Feed', icon: Newspaper },
  { href: '/friends', label: 'Friends', icon: Users },
  {
    href: '/notifications',
    label: 'Notifications',
    icon: Bell,
    showUnreadBadge: true,
  },
  { href: '/library', label: 'My Library', icon: Library },
  { href: '/profile', label: 'Profile', icon: UserRound },
  { href: '/onboarding/genres', label: 'Interests', icon: SlidersHorizontal },
];

function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteHeader({
  greeting,
}: {
  greeting?: string | null;
}) {
  const logout = useAuthStore((state) => state.logout);
  const router = useRouter();
  const pathname = usePathname();
  const unreadQuery = useUnreadNotificationCount();
  const unreadCount = unreadQuery.data?.count ?? 0;
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  async function handleLogout() {
    await logout();
    router.replace('/');
  }

  return (
    <header className="border-b border-border/70 pb-4 sm:pb-5">
      <div className="flex items-start justify-between gap-3 sm:items-end sm:gap-4">
        <div className="min-w-0 flex-1">
          <Link
            href="/"
            className="font-display text-[2rem] leading-none tracking-tight text-ink sm:text-5xl"
          >
            Libris
          </Link>
          {greeting ? (
            <p className="mt-2 max-w-xl text-sm leading-snug text-secondary sm:text-base">
              {greeting}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          className="btn-ghost inline-flex shrink-0 items-center gap-2 lg:hidden"
          aria-expanded={menuOpen}
          aria-controls="app-nav-mobile"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
          <span>{menuOpen ? 'Close' : 'Menu'}</span>
        </button>

        <nav
          className="hidden lg:flex lg:items-center lg:gap-1.5"
          aria-label="App"
        >
          <div className="flex items-center gap-1.5">
            {NAV_ITEMS.map((item) => {
              const active = isActivePath(pathname, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-icon-link ${active ? 'nav-icon-link-active' : ''}`}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  data-tooltip={item.label}
                >
                  <Icon
                    className="h-5 w-5"
                    aria-hidden="true"
                    strokeWidth={1.75}
                  />
                  {item.showUnreadBadge && unreadCount > 0 ? (
                    <span
                      aria-label={`${unreadCount} unread`}
                      className="nav-icon-badge"
                    >
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => void handleLogout()}
          >
            Sign out
          </button>
        </nav>
      </div>

      {menuOpen ? (
        <nav
          id="app-nav-mobile"
          className="mt-4 flex flex-col gap-2 lg:hidden"
          aria-label="App"
        >
          {NAV_ITEMS.map((item) => {
            const active = isActivePath(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-mobile-link ${
                  active ? 'nav-mobile-link-active' : ''
                }`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setMenuOpen(false)}
              >
                <Icon
                  className="h-5 w-5 shrink-0"
                  aria-hidden="true"
                  strokeWidth={1.75}
                />
                <span className="flex-1 text-left">{item.label}</span>
                {item.showUnreadBadge && unreadCount > 0 ? (
                  <span
                    aria-label={`${unreadCount} unread`}
                    className="inline-flex min-w-6 items-center justify-center rounded-md bg-accent px-1.5 py-0.5 text-xs font-semibold text-canvas"
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
          <button
            type="button"
            className="btn-ghost mt-1 w-full justify-center"
            onClick={() => void handleLogout()}
          >
            Sign out
          </button>
        </nav>
      ) : null}
    </header>
  );
}
