'use client';

import { useEffect, useState } from 'react';

import { ActivityCard } from '@/components/social/activity-card';
import { SiteHeader } from '@/components/site-header';
import { useFeed } from '@/hooks/use-social';
import type { ActivityItem } from '@/lib/social';

const PAGE_SIZE = 12;

export default function FeedPage() {
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<ActivityItem[]>([]);
  const feedQuery = useFeed({ limit: PAGE_SIZE, offset });

  useEffect(() => {
    if (!feedQuery.data) {
      return;
    }
    setItems((prev) => {
      if (offset === 0) {
        return feedQuery.data.items;
      }
      const seen = new Set(prev.map((row) => row.id));
      const next = feedQuery.data.items.filter((row) => !seen.has(row.id));
      return [...prev, ...next];
    });
  }, [feedQuery.data, offset]);

  const total = feedQuery.data?.total ?? 0;
  const canLoadMore = items.length < total;
  const loadingMore = feedQuery.isFetching && offset > 0;

  function retry() {
    setOffset(0);
    setItems([]);
    void feedQuery.refetch();
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 sm:px-6">
      <SiteHeader greeting="From readers you follow" />

      <section className="mt-10 space-y-6">
        <div>
          <h1 className="font-display text-4xl text-ink">Activity feed</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink/65">
            Recent library and review updates from you and people you follow.
          </p>
        </div>

        {feedQuery.isLoading && offset === 0 ? (
          <p className="text-sm text-ink/60">Loading your feed…</p>
        ) : null}

        {feedQuery.isError && offset === 0 ? (
          <div className="space-y-2 text-sm text-ink/70">
            <p>Could not load your feed.</p>
            <button
              type="button"
              className="rounded-md border border-ink/15 px-3 py-1.5"
              onClick={() => void retry()}
            >
              Retry
            </button>
          </div>
        ) : null}

        {feedQuery.isSuccess && items.length === 0 ? (
          <p className="text-sm text-ink/60">
            Nothing in your feed yet. Follow other readers or add books to your
            library to see activity here.
          </p>
        ) : null}

        <div>
          {items.map((item) => (
            <ActivityCard key={item.id} item={item} />
          ))}
        </div>

        {canLoadMore ? (
          <button
            type="button"
            disabled={feedQuery.isFetching}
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