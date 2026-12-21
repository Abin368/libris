'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

import { CompactButton } from '@/components/friends/compact-button';
import { ListState } from '@/components/friends/list-pager';
import { ActivityCard } from '@/components/social/activity-card';
import { useFriendFeed } from '@/hooks/use-activity-engagement';

const PAGE_SIZE = 12;

export function FriendFeed() {
  const feed = useFriendFeed(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasNextPage || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const seen = new Set<string>();
  const items = (feed.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (item) => {
      if (seen.has(item.id)) {
        return false;
      }
      seen.add(item.id);
      return true;
    },
  );

  return (
    <div className="space-y-4">
      <ListState
        loading={feed.isLoading}
        error={feed.isError && items.length === 0}
        empty={feed.isSuccess && items.length === 0}
        loadingLabel="Loading friend activity…"
        errorLabel="Could not load friend activity."
        emptyLabel={
          <>
            No friend activity yet.{' '}
            <Link href="/friends" className="text-accent underline-offset-2 hover:underline">
              Find friends
            </Link>{' '}
            or start reading to see updates here.
          </>
        }
        onRetry={() => void feed.refetch()}
      />

      {items.length > 0 ? (
        <div>
          {items.map((item) => (
            <ActivityCard key={item.id} item={item} />
          ))}
        </div>
      ) : null}

      <div ref={sentinelRef} aria-hidden />

      {feed.isFetchNextPageError ? (
        <p role="alert" className="text-sm text-red-300">
          Could not load more activity.
        </p>
      ) : null}

      {hasNextPage ? (
        <CompactButton
          disabled={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {isFetchingNextPage ? 'Loading…' : 'Load more'}
        </CompactButton>
      ) : null}
      {isFetchingNextPage ? (
        <p className="sr-only" role="status" aria-live="polite">
          Loading more activity
        </p>
      ) : null}
    </div>
  );
}
