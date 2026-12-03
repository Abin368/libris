'use client';

import Link from 'next/link';

import { BookCover } from '@/components/book-cover';
import { ReaderAvatar } from '@/components/social/reader-avatar';
import {
  activityActionLabel,
  activityMetadataLine,
  displayActorName,
  formatActivityDate,
  formatBookAuthors,
  type ActivityItem,
} from '@/lib/social';

type ActivityCardProps = {
  item: ActivityItem;
};

export function ActivityCard({ item }: ActivityCardProps) {
  const metaLine = activityMetadataLine(item);
  const actorName = displayActorName(item.actor.displayName);

  return (
    <article className="flex gap-3 border-t border-ink/10 py-4 first:border-t-0 first:pt-0">
      <ReaderAvatar profile={item.actor} size="md" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm text-ink">
            <Link
              href={`/users/${item.actor.id}`}
              className="font-medium text-ink underline-offset-2 hover:underline"
            >
              {actorName}
            </Link>{' '}
            <span className="text-ink/75">{activityActionLabel(item.activityType)}</span>
          </p>
          <time
            className="shrink-0 text-xs text-ink/50"
            dateTime={item.occurredAt}
          >
            {formatActivityDate(item.occurredAt)}
          </time>
        </div>

        {item.book ? (
          <div className="flex gap-3 rounded-xl border border-ink/10 bg-elevated p-3">
            <div className="relative h-16 w-11 shrink-0 overflow-hidden rounded border border-ink/10">
              <BookCover
                title={item.book.title}
                authors={item.book.authors}
                coverImageUrl={item.book.coverImageUrl}
                sizes="44px"
              />
            </div>
            <div className="min-w-0">
              <Link
                href={`/books/${item.book.id}`}
                className="font-display text-base text-ink underline-offset-2 hover:underline"
              >
                {item.book.title}
              </Link>
              <p className="mt-0.5 text-xs text-ink/55">
                {formatBookAuthors(item.book.authors)}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-ink/50">Book details unavailable</p>
        )}

        {metaLine ? (
          <p className="text-xs text-ink/60">{metaLine}</p>
        ) : null}
      </div>
    </article>
  );
}