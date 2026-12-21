'use client';

import { useRef, type KeyboardEvent } from 'react';

export const FRIENDS_TABS = ['friends', 'requests', 'find', 'blocked'] as const;
export type FriendsTab = (typeof FRIENDS_TABS)[number];

const TAB_LABELS: Record<FriendsTab, string> = {
  friends: 'Friends',
  requests: 'Requests',
  find: 'Find readers',
  blocked: 'Blocked',
};

export function parseFriendsTab(value: string | null | undefined): FriendsTab {
  return FRIENDS_TABS.includes(value as FriendsTab)
    ? (value as FriendsTab)
    : 'friends';
}

export function friendsTabId(tab: FriendsTab): string {
  return `friends-tab-${tab}`;
}

export function friendsPanelId(tab: FriendsTab): string {
  return `friends-panel-${tab}`;
}

export function FriendsTabs({
  active,
  onChange,
  requestCount,
}: {
  active: FriendsTab;
  onChange: (tab: FriendsTab) => void;
  requestCount: number;
}) {
  const refs = useRef<Record<FriendsTab, HTMLButtonElement | null>>({
    friends: null,
    requests: null,
    find: null,
    blocked: null,
  });

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = FRIENDS_TABS.indexOf(active);
    let next: FriendsTab | null = null;
    if (event.key === 'ArrowRight') {
      next = FRIENDS_TABS[(index + 1) % FRIENDS_TABS.length]!;
    } else if (event.key === 'ArrowLeft') {
      next = FRIENDS_TABS[(index - 1 + FRIENDS_TABS.length) % FRIENDS_TABS.length]!;
    } else if (event.key === 'Home') {
      next = FRIENDS_TABS[0];
    } else if (event.key === 'End') {
      next = FRIENDS_TABS[FRIENDS_TABS.length - 1]!;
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
      aria-label="Friends sections"
      className="-mx-1 flex gap-1 overflow-x-auto border-b border-border/70 px-1"
      onKeyDown={onKeyDown}
    >
      {FRIENDS_TABS.map((tab) => {
        const selected = tab === active;
        return (
          <button
            key={tab}
            ref={(node) => {
              refs.current[tab] = node;
            }}
            id={friendsTabId(tab)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={friendsPanelId(tab)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab)}
            className={`relative inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent/50 ${
              selected
                ? 'text-accent shadow-[inset_0_-2px_0_0_var(--accent)]'
                : 'text-secondary hover:text-ink'
            }`}
          >
            {TAB_LABELS[tab]}
            {tab === 'requests' && requestCount > 0 ? (
              <span
                className="inline-flex min-w-5 items-center justify-center rounded-md bg-accent px-1 py-0.5 text-[0.65rem] font-semibold leading-none text-canvas"
                aria-label={`${requestCount} pending`}
              >
                {requestCount > 99 ? '99+' : requestCount}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
