'use client';

import { useRef, type KeyboardEvent } from 'react';

export const FEED_TABS = ['friends', 'following'] as const;
export type FeedTab = (typeof FEED_TABS)[number];

const TAB_LABELS: Record<FeedTab, string> = {
  friends: 'Friends',
  following: 'Following',
};

export function feedTabId(tab: FeedTab): string {
  return `feed-tab-${tab}`;
}

export function feedPanelId(tab: FeedTab): string {
  return `feed-panel-${tab}`;
}

export function FeedTabs({
  active,
  onChange,
}: {
  active: FeedTab;
  onChange: (tab: FeedTab) => void;
}) {
  const refs = useRef<Record<FeedTab, HTMLButtonElement | null>>({
    friends: null,
    following: null,
  });

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = FEED_TABS.indexOf(active);
    let next: FeedTab | null = null;
    if (event.key === 'ArrowRight') {
      next = FEED_TABS[(index + 1) % FEED_TABS.length]!;
    } else if (event.key === 'ArrowLeft') {
      next = FEED_TABS[(index - 1 + FEED_TABS.length) % FEED_TABS.length]!;
    } else if (event.key === 'Home') {
      next = FEED_TABS[0];
    } else if (event.key === 'End') {
      next = FEED_TABS[FEED_TABS.length - 1]!;
    }
    if (next) {
      event.preventDefault();
      onChange(next);
      refs.current[next]?.focus();
    }
  }

  return (
    <div
      role="tablist"
      aria-label="Feed sections"
      className="-mx-1 flex gap-1 overflow-x-auto border-b border-border/70 px-1"
      onKeyDown={onKeyDown}
    >
      {FEED_TABS.map((tab) => {
        const selected = tab === active;
        return (
          <button
            key={tab}
            ref={(node) => {
              refs.current[tab] = node;
            }}
            id={feedTabId(tab)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={feedPanelId(tab)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab)}
            className={`relative inline-flex min-h-10 shrink-0 items-center whitespace-nowrap px-3 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent/50 ${
              selected
                ? 'text-accent shadow-[inset_0_-2px_0_0_var(--accent)]'
                : 'text-secondary hover:text-ink'
            }`}
          >
            {TAB_LABELS[tab]}
          </button>
        );
      })}
    </div>
  );
}
