'use client';

import Link from 'next/link';

import { ADMIN_NAV_ITEMS } from '@/components/admin/admin-nav';

export default function AdminHomePage() {
  const sections = ADMIN_NAV_ITEMS.filter((item) => item.href !== '/admin');

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
          Administration
        </p>
        <h1 className="font-display text-4xl text-ink sm:text-5xl">
          Admin portal
        </h1>
        <p className="max-w-2xl text-base text-secondary">
          Manage catalog cover quality and administrator accounts. Use the
          sidebar to open an available section.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {sections.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group rounded-2xl border border-border bg-surface/80 p-5 transition hover:border-accent/50 hover:bg-elevated/80"
            >
              <Icon
                className="h-6 w-6 text-accent"
                aria-hidden="true"
                strokeWidth={1.75}
              />
              <h2 className="mt-4 font-display text-2xl text-ink group-hover:text-accent">
                {item.label}
              </h2>
              <p className="mt-2 text-sm text-secondary">{item.description}</p>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
