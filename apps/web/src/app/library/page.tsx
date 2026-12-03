'use client';

import { useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';

import { LibraryEntryCard } from '@/components/library-entry-card';
import { SiteHeader } from '@/components/site-header';
import {
  useLibraryCounts,
  useLibraryList,
} from '@/hooks/use-library';
import { api } from '@/lib/api-client';
import {
  READING_STATUS_LABELS,
  type ReadingStatus,
} from '@/lib/library';

const PAGE_SIZE = 12;

type StatusFilter = 'ALL' | ReadingStatus;

const FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'WANT_TO_READ', label: READING_STATUS_LABELS.WANT_TO_READ },
  {
    id: 'CURRENTLY_READING',
    label: READING_STATUS_LABELS.CURRENTLY_READING,
  },
  { id: 'READ', label: READING_STATUS_LABELS.READ },
];

export default function LibraryPage() {
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [offset, setOffset] = useState(0);

  const listParams = useMemo(
    () => ({
      status: filter === 'ALL' ? undefined : filter,
      limit: PAGE_SIZE,
      offset,
    }),
    [filter, offset],
  );

  const countsQuery = useLibraryCounts();
  const listQuery = useLibraryList(listParams);

  const bookIds = useMemo(
    () => [...new Set((listQuery.data?.items ?? []).map((item) => item.bookId))],
    [listQuery.data?.items],
  );

  const bookQueries = useQueries({
    queries: bookIds.map((bookId) => ({
      queryKey: ['books', 'stored', bookId],
      queryFn: () => api.storedBook(bookId),
      staleTime: 5 * 60_000,
    })),
  });

  const booksById = useMemo(() => {
    const map = new Map<string, (typeof bookQueries)[number]['data']>();
    bookIds.forEach((bookId, index) => {
      map.set(bookId, bookQueries[index]?.data);
    });
    return map;
  }, [bookIds, bookQueries]);

  const total = listQuery.data?.total ?? 0;
  const canPrev = offset > 0;
  const canNext = offset + PAGE_SIZE < total;

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6">
      <SiteHeader greeting="Your personal shelf" />

      <section className="mt-10 space-y-6">
        <div>
          <h1 className="font-display text-4xl text-ink">My Library</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink/65">
            Track what you want to read, what you are reading now, and what you
            have finished.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <CountCard
            label="Total"
            value={countsQuery.data?.total}
            loading={countsQuery.isLoading}
          />
          <CountCard
            label="Want to read"
            value={countsQuery.data?.wantToRead}
            loading={countsQuery.isLoading}
          />
          <CountCard
            label="Currently reading"
            value={countsQuery.data?.currentlyReading}
            loading={countsQuery.isLoading}
          />
          <CountCard
            label="Read"
            value={countsQuery.data?.read}
            loading={countsQuery.isLoading}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setFilter(item.id);
                setOffset(0);
              }}
              className={
                filter === item.id
                  ? 'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-canvas'
                  : 'rounded-md border border-ink/15 px-3 py-1.5 text-sm text-ink/75 hover:border-ink/30'
              }
            >
              {item.label}
            </button>
          ))}
        </div>

        {listQuery.isLoading ? (
          <p className="text-sm text-ink/60">Loading your library…</p>
        ) : null}

        {listQuery.isError ? (
          <div className="space-y-2 text-sm text-ink/70">
            <p>Could not load your library.</p>
            <button
              type="button"
              className="rounded-md border border-ink/15 px-3 py-1.5"
              onClick={() => void listQuery.refetch()}
            >
              Retry
            </button>
          </div>
        ) : null}

        {listQuery.isSuccess && listQuery.data.items.length === 0 ? (
          <p className="text-sm text-ink/60">
            No books in this view yet. Save a title from discovery to add it
            here.
          </p>
        ) : null}

        <div>
          {listQuery.data?.items.map((entry) => (
            <LibraryEntryCard
              key={entry.id}
              entry={entry}
              book={booksById.get(entry.bookId)}
              bookLoading={
                bookQueries[bookIds.indexOf(entry.bookId)]?.isLoading ?? false
              }
            />
          ))}
        </div>

        {total > PAGE_SIZE ? (
          <div className="flex items-center justify-between gap-3 pt-2">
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
              disabled={!canNext}
              onClick={() => setOffset((value) => value + PAGE_SIZE)}
              className="rounded-md border border-ink/15 px-3 py-1.5 text-sm disabled:opacity-40"
            >
              Next
            </button>
          </div>
        ) : null}
      </section>
    </main>
  );
}

function CountCard({
  label,
  value,
  loading,
}: {
  label: string;
  value: number | undefined;
  loading: boolean;
}) {
  return (
    <div className="rounded-md border border-ink/10 px-3 py-3">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/45">{label}</p>
      <p className="mt-1 font-display text-3xl text-ink">
        {loading ? '—' : (value ?? 0)}
      </p>
    </div>
  );
}
