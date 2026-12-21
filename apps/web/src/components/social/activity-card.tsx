'use client';

import Link from 'next/link';
import { useId, useState } from 'react';

import { BookCover } from '@/components/book-cover';
import { ReadingProgressBar } from '@/components/library-entry-card';
import { ActivityComments } from '@/components/social/activity-comments';
import { ActivityEngagementBar } from '@/components/social/activity-engagement-bar';
import { ReaderAvatar } from '@/components/social/reader-avatar';
import { formatLibrisId } from '@/lib/friends';
import {
  activityActionLabel,
  activityMetadataLine,
  activityProgress,
  displayActorName,
  formatActivityDate,
  formatBookAuthors,
  type ActivityItem,
} from '@/lib/social';

type ActivityCardProps = {
  item: ActivityItem;
  /** Show the comment thread without requiring a toggle (activity detail page). */
  defaultCommentsOpen?: boolean;
};

export function ActivityCard({
  item,
  defaultCommentsOpen = false,
}: ActivityCardProps) {
  const commentsPanelId = useId();
  const [commentsOpen, setCommentsOpen] = useState(defaultCommentsOpen);
  const progress = activityProgress(item);
  const metaLine = progress && item.book ? null : activityMetadataLine(item);
  const actorName = displayActorName(item.actor.displayName);
  const librisId = formatLibrisId(item.actor.librisId);
  const engagement = item.engagement ?? null;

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
            {librisId ? (
              <span className="text-xs text-muted">{librisId} </span>
            ) : null}
            <span className="text-ink/75">{activityActionLabel(item.activityType)}</span>
          </p>
          {engagement ? (
            <Link
              href={`/activity/${item.id}`}
              className="shrink-0 text-xs text-ink/50 underline-offset-2 hover:text-ink hover:underline"
            >
              <time dateTime={item.occurredAt}>
                {formatActivityDate(item.occurredAt)}
              </time>
            </Link>
          ) : (
            <time
              className="shrink-0 text-xs text-ink/50"
              dateTime={item.occurredAt}
            >
              {formatActivityDate(item.occurredAt)}
            </time>
          )}
        </div>

        {item.book ? (
          <div className="flex gap-3 rounded-xl border border-ink/10 bg-elevated p-3">
            <div className="relative h-16 w-11 shrink-0 overflow-hidden rounded border border-ink/10 sm:h-20 sm:w-14">
              <BookCover
                title={item.book.title}
                authors={item.book.authors}
                coverImageUrl={item.book.coverImageUrl}
                sizes="56px"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div>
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
              {progress ? (
                <ReadingProgressBar
                  percent={progress.percent}
                  currentPage={progress.currentPage}
                  totalPages={progress.totalPages}
                />
              ) : null}
            </div>
          </div>
        ) : (
          <p className="text-xs text-ink/50">Book details unavailable</p>
        )}

        {metaLine ? (
          <p className="text-xs text-ink/60">{metaLine}</p>
        ) : null}

        {engagement ? (
          <>
            <ActivityEngagementBar
              activityId={item.id}
              engagement={engagement}
              commentsOpen={commentsOpen}
              commentsPanelId={commentsPanelId}
              onToggleComments={() => setCommentsOpen((open) => !open)}
            />
            {commentsOpen ? (
              <ActivityComments
                id={commentsPanelId}
                activityId={item.id}
                canInteract={engagement.canInteract}
              />
            ) : null}
          </>
        ) : null}
      </div>
    </article>
  );
}
