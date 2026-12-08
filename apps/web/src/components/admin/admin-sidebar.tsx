'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  ADMIN_NAV_ITEMS,
  isAdminNavActive,
} from '@/components/admin/admin-nav';
import { useUnreadNotificationCount } from '@/hooks/use-notifications';
import { useAuthStore } from '@/stores/auth-store';

export function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const logout = useAuthStore((state) => state.logout);
  const role = useAuthStore((state) => state.role);
  const accessToken = useAuthStore((state) => state.accessToken);
  const unreadQuery = useUnreadNotificationCount({
    enabled: Boolean(accessToken) && role === 'ADMIN',
    refetchInterval: 60_000,
  });
  const unreadCount = unreadQuery.data?.count ?? 0;
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  async function handleLogout() {
    await logout();
    router.replace('/');
  }

  const nav = (
    <nav className="flex flex-col gap-1" aria-label="Admin">
      {ADMIN_NAV_ITEMS.map((item) => {
        const active = isAdminNavActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`group flex items-start gap-3 rounded-xl px-3 py-2.5 transition ${
              active
                ? 'bg-accent/15 text-accent ring-1 ring-accent/40'
                : 'text-secondary hover:bg-elevated hover:text-ink'
            }`}
            aria-current={active ? 'page' : undefined}
            onClick={() => setMobileOpen(false)}
          >
            <Icon
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                active ? 'text-accent' : 'text-muted group-hover:text-accent'
              }`}
              aria-hidden="true"
              strokeWidth={1.75}
            />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="block text-sm font-semibold">{item.label}</span>
                {item.showUnreadBadge && unreadCount > 0 ? (
                  <span
                    className="inline-flex min-w-5 items-center justify-center rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-canvas"
                    aria-label={`${unreadCount} unread notifications`}
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                {item.description}
              </span>
            </span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      <aside className="hidden w-72 shrink-0 flex-col border-r border-border/80 bg-surface/70 lg:flex">
        <div className="border-b border-border/80 px-5 py-5">
          <Link
            href="/admin"
            className="font-display text-3xl tracking-tight text-accent"
          >
            Libris
          </Link>
          <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-muted">
            Admin portal
          </p>
        </div>
        <div className="flex-1 px-3 py-4">{nav}</div>
        <div className="border-t border-border/80 px-4 py-4">
          <button
            type="button"
            className="btn-secondary w-full justify-center text-sm"
            onClick={() => void handleLogout()}
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="sticky top-0 z-20 border-b border-border/80 bg-canvas/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Link
              href="/admin"
              className="font-display text-2xl tracking-tight text-accent"
            >
              Libris
            </Link>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
              Admin
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost inline-flex items-center gap-2"
            aria-expanded={mobileOpen}
            aria-controls="admin-nav-mobile"
            aria-label={mobileOpen ? 'Close admin menu' : 'Open admin menu'}
            onClick={() => setMobileOpen((open) => !open)}
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
            <span>{mobileOpen ? 'Close' : 'Menu'}</span>
          </button>
        </div>
        {mobileOpen ? (
          <div id="admin-nav-mobile" className="mt-3 space-y-3 pb-2">
            {nav}
            <div className="border-t border-border/80 pt-3">
              <button
                type="button"
                className="btn-secondary w-full justify-center text-sm"
                onClick={() => void handleLogout()}
              >
                Sign out
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}
