'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { useId, useState } from 'react';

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
import {
  useAcceptFriendRequest,
  useCancelFriendRequest,
  useIncomingFriendRequests,
  useOutgoingFriendRequests,
  useRejectFriendRequest,
} from '@/hooks/use-friends';
import type { ApiError } from '@/lib/api-client';
import {
  formatFriendDate,
  friendshipErrorMessage,
  type FriendRequestItem,
  type PaginatedFriendRequests,
} from '@/lib/friends';
import { displayActorName } from '@/lib/social';

export const REQUESTS_PAGE_SIZE = 10;
const PAGE_SIZE = REQUESTS_PAGE_SIZE;

export function FriendRequestsPanel() {
  return (
    <div className="space-y-8">
      <IncomingRequests />
      <OutgoingRequests />
    </div>
  );
}

function RequestSection({
  title,
  query,
  offset,
  setOffset,
  labels,
  renderRow,
}: {
  title: string;
  query: UseQueryResult<PaginatedFriendRequests, ApiError>;
  offset: number;
  setOffset: (offset: number) => void;
  labels: { loading: string; error: string; empty: string };
  renderRow: (item: FriendRequestItem) => React.ReactNode;
}) {
  const headingId = useId();
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  useStepBackWhenEmpty(
    query.isSuccess && items.length === 0,
    offset,
    PAGE_SIZE,
    setOffset,
  );

  return (
    <section aria-labelledby={headingId} className="space-y-1">
      <h2
        id={headingId}
        className="flex items-baseline gap-2 font-display text-xl text-ink"
      >
        {title}
        {total > 0 ? (
          <span className="font-body text-sm text-muted">({total})</span>
        ) : null}
      </h2>
      <ListState
        loading={query.isLoading}
        error={query.isError}
        empty={query.isSuccess && items.length === 0}
        loadingLabel={labels.loading}
        errorLabel={labels.error}
        emptyLabel={labels.empty}
        onRetry={() => void query.refetch()}
      />
      {items.length > 0 ? (
        <ul className="divide-y divide-border/70">
          {items.map((item) => (
            <li key={item.id}>{renderRow(item)}</li>
          ))}
        </ul>
      ) : null}
      <ListPager
        offset={offset}
        pageSize={PAGE_SIZE}
        total={total}
        disabled={query.isFetching}
        onChange={setOffset}
      />
    </section>
  );
}

function IncomingRequests() {
  const [offset, setOffset] = useState(0);
  const query = useIncomingFriendRequests({ limit: PAGE_SIZE, offset });
  return (
    <RequestSection
      title="Received"
      query={query}
      offset={offset}
      setOffset={setOffset}
      labels={{
        loading: 'Loading requests…',
        error: 'Could not load friend requests.',
        empty: 'No pending requests.',
      }}
      renderRow={(item) => <IncomingRequestRow item={item} />}
    />
  );
}

function OutgoingRequests() {
  const [offset, setOffset] = useState(0);
  const query = useOutgoingFriendRequests({ limit: PAGE_SIZE, offset });
  return (
    <RequestSection
      title="Sent"
      query={query}
      offset={offset}
      setOffset={setOffset}
      labels={{
        loading: 'Loading sent requests…',
        error: 'Could not load sent requests.',
        empty: 'You have no outgoing requests.',
      }}
      renderRow={(item) => <OutgoingRequestRow item={item} />}
    />
  );
}

function IncomingRequestRow({ item }: { item: FriendRequestItem }) {
  const accept = useAcceptFriendRequest();
  const reject = useRejectFriendRequest();
  const [error, setError] = useState<string | null>(null);
  const busy = accept.isPending || reject.isPending;
  const name = displayActorName(item.user.displayName);

  function onAccept() {
    if (busy) {
      return;
    }
    setError(null);
    accept.mutate(item.id, {
      onError: (err) =>
        setError(friendshipErrorMessage(err, 'Could not accept this request.')),
    });
  }

  function onReject() {
    if (busy) {
      return;
    }
    setError(null);
    reject.mutate(
      { requestId: item.id, userId: item.user.id },
      {
        onError: (err) =>
          setError(friendshipErrorMessage(err, 'Could not reject this request.')),
      },
    );
  }

  return (
    <ReaderRow
      user={item.user}
      meta={`Sent ${formatFriendDate(item.createdAt)}`}
      actions={
        <>
          <CompactButton
            variant="primary"
            disabled={busy}
            aria-label={`Accept friend request from ${name}`}
            onClick={onAccept}
          >
            {accept.isPending ? 'Accepting…' : 'Accept'}
          </CompactButton>
          <CompactButton
            disabled={busy}
            aria-label={`Reject friend request from ${name}`}
            onClick={onReject}
          >
            {reject.isPending ? 'Rejecting…' : 'Reject'}
          </CompactButton>
        </>
      }
      footer={error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
    />
  );
}

function OutgoingRequestRow({ item }: { item: FriendRequestItem }) {
  const cancel = useCancelFriendRequest();
  const [error, setError] = useState<string | null>(null);
  const name = displayActorName(item.user.displayName);

  function onCancel() {
    if (cancel.isPending) {
      return;
    }
    setError(null);
    cancel.mutate(
      { requestId: item.id, userId: item.user.id },
      {
        onError: (err) =>
          setError(friendshipErrorMessage(err, 'Could not cancel this request.')),
      },
    );
  }

  return (
    <ReaderRow
      user={item.user}
      meta={`Sent ${formatFriendDate(item.createdAt)}`}
      actions={
        <CompactButton
          disabled={cancel.isPending}
          aria-label={`Cancel friend request to ${name}`}
          onClick={onCancel}
        >
          {cancel.isPending ? 'Cancelling…' : 'Cancel'}
        </CompactButton>
      }
      footer={error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
    />
  );
}
