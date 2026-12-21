'use client';

import { useState } from 'react';

import {
  BlockReaderDialog,
  UnfriendDialog,
} from '@/components/friends/friendship-dialogs';
import {
  ListPager,
  ListState,
  useStepBackWhenEmpty,
} from '@/components/friends/list-pager';
import { ReaderRow } from '@/components/friends/reader-row';
import { OverflowMenu } from '@/components/overflow-menu';
import { useFriends } from '@/hooks/use-friends';
import { formatFriendDate, type RelationshipUser } from '@/lib/friends';
import { displayActorName } from '@/lib/social';

const PAGE_SIZE = 20;

export function FriendsList({ onFindReaders }: { onFindReaders?: () => void }) {
  const [offset, setOffset] = useState(0);
  const [unfriendTarget, setUnfriendTarget] = useState<RelationshipUser | null>(null);
  const [blockTarget, setBlockTarget] = useState<RelationshipUser | null>(null);
  const query = useFriends({ limit: PAGE_SIZE, offset });
  const items = query.data?.items ?? [];
  useStepBackWhenEmpty(
    query.isSuccess && items.length === 0,
    offset,
    PAGE_SIZE,
    setOffset,
  );

  return (
    <div>
      <ListState
        loading={query.isLoading}
        error={query.isError}
        empty={query.isSuccess && items.length === 0}
        loadingLabel="Loading friends…"
        errorLabel="Could not load your friends."
        emptyLabel={
          <>
            No friends yet.{' '}
            {onFindReaders ? (
              <button
                type="button"
                className="text-accent underline-offset-4 hover:underline"
                onClick={onFindReaders}
              >
                Find readers
              </button>
            ) : null}
          </>
        }
        onRetry={() => void query.refetch()}
      />

      {items.length > 0 ? (
        <ul className="divide-y divide-border/70">
          {items.map((item) => {
            const name = displayActorName(item.profile.displayName);
            return (
              <li key={item.userId}>
                <ReaderRow
                  user={item.profile}
                  meta={`Friends since ${formatFriendDate(item.since)}`}
                  actions={
                    <OverflowMenu
                      label={`Actions for ${name}`}
                      items={[
                        {
                          id: 'unfriend',
                          label: 'Unfriend',
                          onSelect: () => setUnfriendTarget(item.profile),
                        },
                        {
                          id: 'block',
                          label: 'Block',
                          onSelect: () => setBlockTarget(item.profile),
                        },
                      ]}
                    />
                  }
                />
              </li>
            );
          })}
        </ul>
      ) : null}

      <ListPager
        offset={offset}
        pageSize={PAGE_SIZE}
        total={query.data?.total ?? 0}
        disabled={query.isFetching}
        onChange={setOffset}
      />

      <UnfriendDialog
        target={unfriendTarget}
        onClose={() => setUnfriendTarget(null)}
      />
      <BlockReaderDialog
        target={blockTarget}
        onClose={() => setBlockTarget(null)}
      />
    </div>
  );
}
