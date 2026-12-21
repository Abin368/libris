'use client';

import Link from 'next/link';
import { useState } from 'react';

import { ReaderAvatar } from '@/components/social/reader-avatar';
import { useFollowers, useFollowing } from '@/hooks/use-social';
import { isNotFoundError } from '@/lib/friends';
import { displayActorName } from '@/lib/social';

const PAGE_SIZE = 20;

type FollowListProps = {
  userId: string;
  mode: 'followers' | 'following';
};

export function FollowList({ userId, mode }: FollowListProps) {
  const [offset, setOffset] = useState(0);

  const followersQuery = useFollowers(mode === 'followers' ? userId : undefined, {
    limit: PAGE_SIZE,
    offset,
  });
  const followingQuery = useFollowing(mode === 'following' ? userId : undefined, {
    limit: PAGE_SIZE,
    offset,
  });

  const query = mode === 'followers' ? followersQuery : followingQuery;
  const total = query.data?.total ?? 0;
  const items = query.data?.items ?? [];
  const canLoadMore = offset + PAGE_SIZE < total;
  const canPrev = offset > 0;

  return (
    <div className="space-y-4">
      {query.isLoading ? (
        <p className="text-sm text-ink/60">Loading…</p>
      ) : null}

      {query.isError && isNotFoundError(query.error) ? (
        <p className="text-sm text-ink/60">This profile isn’t available.</p>
      ) : null}

      {query.isError && !isNotFoundError(query.error) ? (
        <div className="space-y-2 text-sm text-ink/70">
          <p>Could not load this list.</p>
          <button
            type="button"
            className="rounded-md border border-ink/15 px-3 py-1.5"
            onClick={() => void query.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {query.isSuccess && items.length === 0 ? (
        <p className="text-sm text-ink/60">No one here yet.</p>
      ) : null}

      <ul className="divide-y divide-ink/10">
        {items.map((row) => (
          <li key={row.userId}>
            <FollowListRow row={row} />
          </li>
        ))}
      </ul>

      {total > PAGE_SIZE ? (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            disabled={!canPrev}
            onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}
            className="rounded-md border border-ink/15 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            Previous
          </button>
          <p className="text-xs text-ink/55">
            Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of{' '}
            {total}
          </p>
          <button
            type="button"
            disabled={!canLoadMore}
            onClick={() => setOffset((value) => value + PAGE_SIZE)}
            className="rounded-md border border-ink/15 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}

function FollowListRow({
  row,
}: {
  row: { userId: string; profile: { id: string; displayName: string; avatarUrl: string | null } };
}) {
  const name = displayActorName(row.profile.displayName);
  return (
    <Link
      href={`/users/${row.userId}`}
      className="flex items-center gap-3 py-3 transition hover:bg-mist/40"
    >
      <ReaderAvatar profile={row.profile} />
      <span className="text-sm font-medium text-ink">{name}</span>
    </Link>
  );
}