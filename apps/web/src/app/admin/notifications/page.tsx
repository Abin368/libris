'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import {
  useDeleteNotification,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from '@/hooks/use-notifications';
import {
  adminNotificationHref,
  formatNotificationDate,
  type NotificationItem,
} from '@/lib/notifications';
import { useAuthStore } from '@/stores/auth-store';

const PAGE_SIZE = 20;

export default function AdminNotificationsPage() {
  const role = useAuthStore((state) => state.role);
  const accessToken = useAuthStore((state) => state.accessToken);
  const enabled = Boolean(accessToken) && role === 'ADMIN';

  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const listQuery = useNotifications(
    { limit: PAGE_SIZE, offset },
    { enabled },
  );
  const unreadQuery = useUnreadNotificationCount({ enabled });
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
  const unreadCount = unreadQuery.data?.count ?? 0;

  function retry() {
    setOffset(0);
    setItems([]);
    void listQuery.refetch();
  }

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
          Admin
        </p>
        <h1 className="font-display text-4xl text-ink sm:text-5xl">
          Notifications
        </h1>
        <p className="max-w-2xl text-sm text-secondary">
          Cover-report alerts and other administrator notices. Stay inside the
          Admin Portal — user-circle notifications are not shown here as social
          destinations.
        </p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-secondary">
          {unreadCount === 0
            ? 'No unread notifications'
            : `${unreadCount} unread`}
        </p>
        <button
          type="button"
          disabled={mutating || unreadCount === 0}
          onClick={() => void markAll.mutateAsync()}
          className="btn-secondary text-sm disabled:opacity-40"
        >
          Mark all read
        </button>
      </div>

      {listQuery.isLoading && offset === 0 ? (
        <p className="state-muted">Loading notifications…</p>
      ) : null}

      {listQuery.isError && offset === 0 ? (
        <div className="space-y-2">
          <p className="state-panel-error">Could not load notifications.</p>
          <button type="button" className="btn-ghost text-sm" onClick={retry}>
            Retry
          </button>
        </div>
      ) : null}

      {listQuery.isSuccess && items.length === 0 ? (
        <p className="state-muted">No notifications yet.</p>
      ) : null}

      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {items.map((item) => {
          const href = adminNotificationHref(item);
          const unread = item.readAt === null;
          return (
            <article
              key={item.id}
              className={`px-4 py-4 sm:px-5 ${unread ? 'bg-accent/10' : ''}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm ${
                      unread ? 'font-medium text-ink' : 'text-ink/80'
                    }`}
                  >
                    {item.title}
                  </p>
                  <p className="mt-1 text-sm text-secondary">{item.message}</p>
                  <p className="mt-2 text-xs text-muted">
                    {formatNotificationDate(item.createdAt)}
                  </p>
                  {href ? (
                    <Link
                      href={href}
                      className="mt-2 inline-block text-sm text-accent underline-offset-4 hover:underline"
                      onClick={() => {
                        if (unread) {
                          void markRead.mutateAsync(item.id);
                        }
                      }}
                    >
                      Open
                    </Link>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {unread ? (
                    <button
                      type="button"
                      disabled={mutating}
                      onClick={() => void markRead.mutateAsync(item.id)}
                      className="rounded-md border border-border px-2.5 py-1 text-xs text-secondary disabled:opacity-40"
                    >
                      Mark read
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void remove.mutateAsync(item.id)}
                    className="rounded-md border border-border px-2.5 py-1 text-xs text-secondary disabled:opacity-40"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {canLoadMore ? (
        <button
          type="button"
          className="btn-secondary"
          disabled={loadingMore}
          onClick={() => setOffset((value) => value + PAGE_SIZE)}
        >
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      ) : null}
    </div>
  );
}
