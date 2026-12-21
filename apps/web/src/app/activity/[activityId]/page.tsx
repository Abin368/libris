'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import { ListState } from '@/components/friends/list-pager';
import { SiteHeader } from '@/components/site-header';
import { ActivityCard } from '@/components/social/activity-card';
import { useActivity } from '@/hooks/use-activity-engagement';
import { isNotFoundError } from '@/lib/friends';
import { parseActivityIdParam } from '@/lib/social';

export default function ActivityDetailPage() {
  const params = useParams<{ activityId: string }>();
  const activityId = parseActivityIdParam(params?.activityId);
  const activityQuery = useActivity(activityId ?? undefined);
  const unavailable =
    activityId === null || isNotFoundError(activityQuery.error);

  return (
    <main className="page-shell-wide">
      <SiteHeader greeting="Reading activity" />

      <section className="w-full max-w-3xl space-y-6">
        <Link
          href="/feed"
          className="text-sm text-secondary underline-offset-2 hover:text-ink hover:underline"
        >
          ← Back to feed
        </Link>

        {unavailable ? (
          <p className="text-sm text-muted">
            This activity is not available. It may have been removed, or it is
            only visible to the reader&apos;s friends.
          </p>
        ) : (
          <ListState
            loading={activityQuery.isLoading}
            error={activityQuery.isError}
            empty={false}
            loadingLabel="Loading activity…"
            errorLabel="Could not load this activity."
            emptyLabel=""
            onRetry={() => void activityQuery.refetch()}
          />
        )}

        {activityQuery.data && !unavailable ? (
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <ActivityCard item={activityQuery.data} defaultCommentsOpen />
          </div>
        ) : null}
      </section>
    </main>
  );
}
