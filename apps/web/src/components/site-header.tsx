'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  Library,
  Menu,
  Newspaper,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';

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
  {
    href: '/notifications',
    label: 'Notifications',
    icon: Bell,
    showUnreadBadge: true,
  },
  { href: '/library', label: 'My Library', icon: Library },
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
        className="btn-ghost inline-flex items-center gap-2 lg:hidden"
        aria-expanded={menuOpen}
        aria-controls="app-nav"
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
        id="app-nav"
        className={`${
          menuOpen ? 'flex' : 'hidden'
        } w-full flex-col items-stretch gap-2 lg:flex lg:w-auto lg:flex-row lg:items-center lg:gap-1.5`}
        aria-label="App"
      >
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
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
                onClick={() => setMenuOpen(false)}
              >
                <Icon className="h-5 w-5" aria-hidden="true" strokeWidth={1.75} />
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
          {isAdmin ? (
            <Link
              href="/admin/book-covers"
              className={`nav-icon-link ${
                pathname.startsWith('/admin/book-covers')
                  ? 'nav-icon-link-active'
                  : ''
              }`}
              aria-label="Cover Admin"
              aria-current={
                pathname.startsWith('/admin/book-covers') ? 'page' : undefined
              }
              data-tooltip="Cover Admin"
              onClick={() => setMenuOpen(false)}
            >
              <ShieldCheck
                className="h-5 w-5"
                aria-hidden="true"
                strokeWidth={1.75}
              />
            </Link>
          ) : null}
        </div>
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
