'use client';

import { useEffect, useState } from 'react';

import { CompactButton } from '@/components/friends/compact-button';
import { ListState } from '@/components/friends/list-pager';
import { ActivityCard } from '@/components/social/activity-card';
import { useFeed } from '@/hooks/use-social';
import type { ActivityItem } from '@/lib/social';

const PAGE_SIZE = 12;

export function FollowingFeed() {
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
    <div className="space-y-4">
      <ListState
        loading={feedQuery.isLoading && offset === 0}
        error={feedQuery.isError && offset === 0}
        empty={feedQuery.isSuccess && items.length === 0}
        loadingLabel="Loading your feed…"
        errorLabel="Could not load your feed."
        emptyLabel="Nothing in your feed yet. Follow other readers or add books to your library to see activity here."
        onRetry={retry}
      />

      <div>
        {items.map((item) => (
          <ActivityCard key={item.id} item={item} />
        ))}
      </div>

      {canLoadMore ? (
        <CompactButton
          disabled={feedQuery.isFetching}
          onClick={() => setOffset((value) => value + PAGE_SIZE)}
        >
          {loadingMore ? 'Loading…' : 'Load more'}
        </CompactButton>
      ) : null}
    </div>
  );
}
