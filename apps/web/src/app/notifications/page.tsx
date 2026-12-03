'use client';

import { useEffect, useState } from 'react';

import { NotificationRow } from '@/components/notifications/notification-row';
import { SiteHeader } from '@/components/site-header';
import {
  useDeleteNotification,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '@/hooks/use-notifications';
import type { NotificationItem } from '@/lib/notifications';

const PAGE_SIZE = 20;

export default function NotificationsPage() {
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const listQuery = useNotifications({ limit: PAGE_SIZE, offset });
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const remove = useDeleteNotification();

  useEffect(() => {
    if (!listQuery.data) {
      return;
    }
    setItems((prev) => {
      if (offset === 0) {
        return listQuery.data.items;
      }
      const seen = new Set(prev.map((row) => row.id));
      const next = listQuery.data.items.filter((row) => !seen.has(row.id));
      return [...prev, ...next];
    });
  }, [listQuery.data, offset]);

  const total = listQuery.data?.total ?? 0;
  const canLoadMore = items.length < total;
  const loadingMore = listQuery.isFetching && offset > 0;
  const mutating =
    markRead.isPending || markAll.isPending || remove.isPending;

  function retry() {
    setOffset(0);
    setItems([]);
    void listQuery.refetch();
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 sm:px-6">
      <SiteHeader greeting="Updates from your reading circle" />

      <section className="mt-10 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-4xl text-ink">Notifications</h1>
            <p className="mt-2 max-w-2xl text-sm text-ink/65">
              Follows, reviews, and reading milestones from people you care
              about.
            </p>
          </div>
          <button
            type="button"
            disabled={mutating || items.every((item) => item.readAt !== null)}
            onClick={() => void markAll.mutateAsync()}
            className="rounded-md border border-ink/15 px-3 py-1.5 text-sm text-ink/80 disabled:opacity-40"
          >
            Mark all read
          </button>
        </div>

        {listQuery.isLoading && offset === 0 ? (
          <p className="text-sm text-ink/60">Loading notifications…</p>
        ) : null}

        {listQuery.isError && offset === 0 ? (
          <div className="space-y-2 text-sm text-ink/70">
            <p>Could not load notifications.</p>
            <button
              type="button"
              className="rounded-md border border-ink/15 px-3 py-1.5"
              onClick={() => void retry()}
            >
              Retry
            </button>
          </div>
        ) : null}

        {listQuery.isSuccess && items.length === 0 ? (
          <p className="text-sm text-ink/60">
            You are all caught up. When someone follows you or a reader you
            follow is active, it will show up here.
          </p>
        ) : null}

        <div>
          {items.map((item) => (
            <NotificationRow
              key={item.id}
              item={item}
              busy={mutating}
              onMarkRead={(id) => void markRead.mutateAsync(id)}
              onDelete={(id) => {
                void remove.mutateAsync(id).then(() => {
                  setItems((prev) => prev.filter((row) => row.id !== id));
                });
              }}
            />
          ))}
        </div>

        {canLoadMore ? (
          <button
            type="button"
            disabled={listQuery.isFetching}
            onClick={() => setOffset((value) => value + PAGE_SIZE)}
            className="rounded-md border border-ink/15 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        ) : null}
      </section>
    </main>
  );
}
