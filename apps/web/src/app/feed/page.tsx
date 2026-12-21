'use client';

import { useState } from 'react';

import { SiteHeader } from '@/components/site-header';
import {
  FeedTabs,
  feedPanelId,
  feedTabId,
  type FeedTab,
} from '@/components/social/feed-tabs';
import { FollowingFeed } from '@/components/social/following-feed';
import { FriendFeed } from '@/components/social/friend-feed';

const TAB_DESCRIPTIONS: Record<FeedTab, string> = {
  friends: 'Reading starts, progress, finished books and reviews from you and your friends.',
  following: 'Recent library and review updates from you and people you follow.',
};

export default function FeedPage() {
  const [tab, setTab] = useState<FeedTab>('friends');

  return (
    <main className="page-shell-wide">
      <SiteHeader greeting="What your reading circle is up to" />

      <section className="w-full max-w-3xl space-y-6">
        <div>
          <h1 className="font-display text-4xl text-ink">Activity feed</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink/65">
            {TAB_DESCRIPTIONS[tab]}
          </p>
        </div>

        <FeedTabs active={tab} onChange={setTab} />

        <div
          role="tabpanel"
          id={feedPanelId(tab)}
          aria-labelledby={feedTabId(tab)}
        >
          {tab === 'friends' ? <FriendFeed /> : <FollowingFeed />}
        </div>
      </section>
    </main>
  );
}
