'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

import { BlockedList } from '@/components/friends/blocked-list';
import {
  FriendRequestsPanel,
  REQUESTS_PAGE_SIZE,
} from '@/components/friends/friend-requests-panel';
import { FriendsList } from '@/components/friends/friends-list';
import {
  FriendsTabs,
  friendsPanelId,
  friendsTabId,
  parseFriendsTab,
  type FriendsTab,
} from '@/components/friends/friends-tabs';
import { ReaderSearch } from '@/components/friends/reader-search';
import { SiteHeader } from '@/components/site-header';
import { useIncomingFriendRequests } from '@/hooks/use-friends';

function FriendsPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = parseFriendsTab(searchParams.get('tab'));
  const incomingQuery = useIncomingFriendRequests({
    limit: REQUESTS_PAGE_SIZE,
    offset: 0,
  });

  function selectTab(next: FriendsTab) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'friends') {
      params.delete('tab');
    } else {
      params.set('tab', next);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <section className="w-full max-w-3xl space-y-4">
      <div>
        <h1 className="font-display text-4xl text-ink">Friends</h1>
        <p className="mt-1 text-sm text-secondary">
          Connect with readers by name or Libris ID.
        </p>
      </div>

      <FriendsTabs
        active={tab}
        onChange={selectTab}
        requestCount={incomingQuery.data?.total ?? 0}
      />

      <div
        id={friendsPanelId(tab)}
        role="tabpanel"
        aria-labelledby={friendsTabId(tab)}
        tabIndex={0}
        className="outline-none"
      >
        {tab === 'friends' ? (
          <FriendsList onFindReaders={() => selectTab('find')} />
        ) : null}
        {tab === 'requests' ? <FriendRequestsPanel /> : null}
        {tab === 'find' ? <ReaderSearch /> : null}
        {tab === 'blocked' ? <BlockedList /> : null}
      </div>
    </section>
  );
}

export default function FriendsPage() {
  return (
    <main className="page-shell-wide">
      <SiteHeader greeting="Your reading circle" />
      <Suspense
        fallback={<p className="text-sm text-muted">Loading friends…</p>}
      >
        <FriendsPageContent />
      </Suspense>
    </main>
  );
}
