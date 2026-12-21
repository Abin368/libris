'use client';

import { Search } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

import { BlockReaderDialog } from '@/components/friends/friendship-dialogs';
import { FriendshipAction } from '@/components/friends/friendship-action';
import { ListPager, ListState } from '@/components/friends/list-pager';
import { ReaderRow } from '@/components/friends/reader-row';
import { OverflowMenu } from '@/components/overflow-menu';
import { useReaderSearch } from '@/hooks/use-friends';
import {
  DISCOVERY_MAX_QUERY_LENGTH,
  DISCOVERY_MIN_QUERY_LENGTH,
  looksLikeLibrisId,
  normaliseDiscoveryQuery,
  type DiscoveryItem,
} from '@/lib/friends';
import { displayActorName } from '@/lib/social';

const PAGE_SIZE = 10;
const DEBOUNCE_MS = 350;

export function ReaderSearch({ debounceMs = DEBOUNCE_MS }: { debounceMs?: number }) {
  const inputId = useId();
  const hintId = useId();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [blockTarget, setBlockTarget] = useState<DiscoveryItem | null>(null);

  useEffect(() => {
    const next = normaliseDiscoveryQuery(input);
    if (next === query) {
      return;
    }
    const timer = setTimeout(() => {
      setQuery(next);
      setOffset(0);
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [input, query, debounceMs]);

  const searchQuery = useReaderSearch(query, { limit: PAGE_SIZE, offset });
  const items = searchQuery.data?.items ?? [];
  const tooShort =
    input.trim().length > 0 &&
    input.trim().length < DISCOVERY_MIN_QUERY_LENGTH;
  const byLibrisId = query !== null && looksLikeLibrisId(query);

  return (
    <div className="space-y-3">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(normaliseDiscoveryQuery(input));
          setOffset(0);
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Search readers by name or Libris ID
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            id={inputId}
            type="search"
            className="input-field py-2 pl-9 text-sm"
            placeholder="Name or Libris ID (e.g. LB-7K3M9QX2)"
            autoComplete="off"
            spellCheck={false}
            maxLength={DISCOVERY_MAX_QUERY_LENGTH}
            value={input}
            aria-describedby={hintId}
            onChange={(event) => setInput(event.target.value)}
          />
        </div>
        <p id={hintId} className="mt-1.5 text-xs text-muted">
          {tooShort
            ? `Type at least ${DISCOVERY_MIN_QUERY_LENGTH} characters.`
            : 'Names match from the start. Paste a full Libris ID for an exact match.'}
        </p>
      </form>

      {query === null ? null : (
        <div aria-live="polite" aria-busy={searchQuery.isFetching}>
          <ListState
            loading={searchQuery.isLoading}
            error={searchQuery.isError}
            empty={searchQuery.isSuccess && items.length === 0}
            loadingLabel="Searching readers…"
            errorLabel="Search failed."
            emptyLabel={
              byLibrisId
                ? 'No reader found with that Libris ID.'
                : `No readers found for “${query}”.`
            }
            onRetry={() => void searchQuery.refetch()}
          />

          {items.length > 0 ? (
            <ul className="divide-y divide-border/70">
              {items.map((item) => {
                const name = displayActorName(item.displayName);
                return (
                  <li key={item.id}>
                    <ReaderRow
                      user={item}
                      meta={item.bio ? <span className="line-clamp-1">{item.bio}</span> : null}
                      actions={
                        <>
                          <FriendshipAction
                            userId={item.id}
                            displayName={name}
                            relationship={item.relationship}
                          />
                          <OverflowMenu
                            label={`More actions for ${name}`}
                            items={[
                              {
                                id: 'block',
                                label: 'Block',
                                onSelect: () => setBlockTarget(item),
                              },
                            ]}
                          />
                        </>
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
            total={searchQuery.data?.total ?? 0}
            disabled={searchQuery.isFetching}
            onChange={setOffset}
          />
        </div>
      )}

      <BlockReaderDialog
        target={blockTarget}
        onClose={() => setBlockTarget(null)}
      />
    </div>
  );
}
