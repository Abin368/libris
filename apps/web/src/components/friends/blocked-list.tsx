'use client';

import { useState } from 'react';

import {
  CompactButton,
  InlineMessage,
} from '@/components/friends/compact-button';
import {
  ListPager,
  ListState,
  useStepBackWhenEmpty,
} from '@/components/friends/list-pager';
import { ReaderRow } from '@/components/friends/reader-row';
import { useBlockedUsers, useUnblockUser } from '@/hooks/use-friends';
import {
  formatFriendDate,
  friendshipErrorMessage,
  type BlockListItem,
} from '@/lib/friends';
import { displayActorName } from '@/lib/social';

const PAGE_SIZE = 20;

export function BlockedList() {
  const [offset, setOffset] = useState(0);
  const query = useBlockedUsers({ limit: PAGE_SIZE, offset });
  const items = query.data?.items ?? [];
  useStepBackWhenEmpty(
    query.isSuccess && items.length === 0,
    offset,
    PAGE_SIZE,
    setOffset,
  );

  return (
    <div>
      <p className="text-sm text-muted">
        Blocked readers cannot see your profile or activity, and you will not
        see theirs.
      </p>
      <ListState
        loading={query.isLoading}
        error={query.isError}
        empty={query.isSuccess && items.length === 0}
        loadingLabel="Loading blocked readers…"
        errorLabel="Could not load blocked readers."
        emptyLabel="You haven’t blocked anyone."
        onRetry={() => void query.refetch()}
      />
      {items.length > 0 ? (
        <ul className="divide-y divide-border/70">
          {items.map((item) => (
            <li key={item.userId}>
              <BlockedRow item={item} />
            </li>
          ))}
        </ul>
      ) : null}
      <ListPager
        offset={offset}
        pageSize={PAGE_SIZE}
        total={query.data?.total ?? 0}
        disabled={query.isFetching}
        onChange={setOffset}
      />
    </div>
  );
}

function BlockedRow({ item }: { item: BlockListItem }) {
  const unblock = useUnblockUser();
  const [error, setError] = useState<string | null>(null);
  const name = displayActorName(item.profile.displayName);

  return (
    <ReaderRow
      user={item.profile}
      linkToProfile={false}
      meta={`Blocked ${formatFriendDate(item.createdAt)}`}
      actions={
        <CompactButton
          disabled={unblock.isPending}
          aria-label={`Unblock ${name}`}
          onClick={() => {
            if (unblock.isPending) {
              return;
            }
            setError(null);
            unblock.mutate(item.userId, {
              onError: (err) =>
                setError(friendshipErrorMessage(err, 'Could not unblock this reader.')),
            });
          }}
        >
          {unblock.isPending ? 'Unblocking…' : 'Unblock'}
        </CompactButton>
      }
      footer={error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
    />
  );
}
