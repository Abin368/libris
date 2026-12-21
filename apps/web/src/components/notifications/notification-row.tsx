'use client';

import Link from 'next/link';

import type { NotificationItem } from '@/lib/notifications';
import {
  formatNotificationDate,
  notificationHref,
  notificationLinkLabel,
} from '@/lib/notifications';

export function NotificationRow({
  item,
  onMarkRead,
  onDelete,
  busy,
}: {
  item: NotificationItem;
  onMarkRead: (id: string) => void;
  onDelete: (id: string) => void;
  busy?: boolean;
}) {
  const href = notificationHref(item);
  const unread = item.readAt === null;

  return (
    <article
      className={`border-b border-ink/10 py-4 ${
        unread ? 'bg-accent/10' : ''
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className={`text-sm ${unread ? 'font-medium text-ink' : 'text-ink/80'}`}>
            {item.title}
          </p>
          <p className="mt-1 text-sm text-ink/65">{item.message}</p>
          <p className="mt-2 text-xs text-ink/45">
            {formatNotificationDate(item.createdAt)}
          </p>
          {href ? (
            <Link
              href={href}
              className="mt-2 inline-block text-sm text-teal underline-offset-4 hover:underline"
            >
              {notificationLinkLabel(item)}
            </Link>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {unread ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onMarkRead(item.id)}
              className="rounded-md border border-ink/15 px-2.5 py-1 text-xs text-ink/80 disabled:opacity-40"
            >
              Mark read
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => onDelete(item.id)}
            className="rounded-md border border-ink/15 px-2.5 py-1 text-xs text-ink/80 disabled:opacity-40"
          >
            Delete
          </button>
        </div>
      </div>
    </article>
  );
}
