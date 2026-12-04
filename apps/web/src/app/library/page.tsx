'use client';

import { useMemo } from 'react';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';

import { BookPageLoader } from '@/components/book-page-loader';
import { EmptyBookshelf } from '@/components/empty-bookshelf';
import { LibraryEntryCard } from '@/components/library-entry-card';
import { SiteHeader } from '@/components/site-header';
import {
  useLibraryCounts,
  useLibraryList,
} from '@/hooks/use-library';
import { api, type ApiError } from '@/lib/api-client';
import {
  READING_STATUS_LABELS,
  type LibraryListResponse,
  type ReadingStatus,
} from '@/lib/library';
import type { StoredBook } from '@/lib/types';

const CATEGORY_LIMIT = 100;

const CATEGORIES: {
  status: ReadingStatus;
  emptyVariant: 'currently-reading' | 'want-to-read' | 'read';
  countKey: 'currentlyReading' | 'wantToRead' | 'read';
}[] = [
  {
    status: 'CURRENTLY_READING',
    countKey: 'currentlyReading',
    emptyVariant: 'currently-reading',
  },
  {
    status: 'WANT_TO_READ',
    countKey: 'wantToRead',
    emptyVariant: 'want-to-read',
  },
  {
    status: 'READ',
    countKey: 'read',
    emptyVariant: 'read',
  },
];

export default function LibraryPage() {
  const countsQuery = useLibraryCounts();

  const currentlyReadingQuery = useLibraryList({
    status: 'CURRENTLY_READING',
    limit: CATEGORY_LIMIT,
    offset: 0,
  });
  const wantToReadQuery = useLibraryList({
    status: 'WANT_TO_READ',
    limit: CATEGORY_LIMIT,
    offset: 0,
  });
  const readQuery = useLibraryList({
    status: 'READ',
    limit: CATEGORY_LIMIT,
    offset: 0,
  });

  const queriesByStatus: Record<
    ReadingStatus,
    UseQueryResult<LibraryListResponse, ApiError>
  > = {
    CURRENTLY_READING: currentlyReadingQuery,
    WANT_TO_READ: wantToReadQuery,
    READ: readQuery,
  };

  const currentlyReadingItems = currentlyReadingQuery.data?.items;
  const wantToReadItems = wantToReadQuery.data?.items;
  const readItems = readQuery.data?.items;

  const bookIds = useMemo(() => {
    const ids = new Set<string>();
    for (const items of [
      currentlyReadingItems,
      wantToReadItems,
      readItems,
    ]) {
      for (const item of items ?? []) {
        ids.add(item.bookId);
      }
    }
    return [...ids];
  }, [currentlyReadingItems, wantToReadItems, readItems]);

  const bookQueries = useQueries({
    queries: bookIds.map((bookId) => ({
      queryKey: ['books', 'stored', bookId],
      queryFn: () => api.storedBook(bookId),
      staleTime: 5 * 60_000,
    })),
  });

  const booksById = useMemo(() => {
    const map = new Map<string, StoredBook | undefined>();
    bookIds.forEach((bookId, index) => {
      map.set(bookId, bookQueries[index]?.data);
    });
    return map;
  }, [bookIds, bookQueries]);

  const bookLoadingById = useMemo(() => {
    const map = new Map<string, boolean>();
    bookIds.forEach((bookId, index) => {
      map.set(bookId, bookQueries[index]?.isLoading ?? false);
    });
    return map;
  }, [bookIds, bookQueries]);

  const listsReady =
    currentlyReadingQuery.isSuccess &&
    wantToReadQuery.isSuccess &&
    readQuery.isSuccess;

  const libraryIsEmpty =
    listsReady &&
    (currentlyReadingItems?.length ?? 0) === 0 &&
    (wantToReadItems?.length ?? 0) === 0 &&
    (readItems?.length ?? 0) === 0;

  const initialLibraryLoading =
    (currentlyReadingQuery.isLoading ||
      wantToReadQuery.isLoading ||
      readQuery.isLoading) &&
    !currentlyReadingQuery.data &&
    !wantToReadQuery.data &&
    !readQuery.data;

  return (
    <main className="page-shell-wide">
      <SiteHeader greeting="Your personal shelf" />

      <section className="space-y-10">
        <div>
          <h1 className="font-display text-4xl text-ink">My Library</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink/65">
            Track what you want to read, what you are reading now, and what you
            have finished.
          </p>
        </div>

        {initialLibraryLoading ? (
          <BookPageLoader
            message="Opening your bookshelf..."
            size="full"
          />
        ) : null}

        {!initialLibraryLoading && libraryIsEmpty ? (
          <EmptyBookshelf variant="library" showIllustration />
        ) : null}

        {!initialLibraryLoading && !libraryIsEmpty ? (
          <>
            <nav
              aria-label="Library categories"
              className="flex flex-wrap gap-2"
            >
              {CATEGORIES.map((category) => {
                const count = countsQuery.data?.[category.countKey];
                const headingCount = countsQuery.isLoading
                  ? null
                  : (count ??
                    queriesByStatus[category.status].data?.total ??
                    0);

                return (
                  <a
                    key={category.status}
                    href={`#library-category-${category.status}`}
                    className="inline-flex items-center gap-2 rounded-md border border-ink/15 px-3 py-1.5 text-sm text-ink/80 transition hover:border-accent/50 hover:text-accent"
                  >
                    <span>{READING_STATUS_LABELS[category.status]}</span>
                    <span className="font-medium text-ink/45">
                      {headingCount === null ? '…' : headingCount}
                    </span>
                  </a>
                );
              })}
            </nav>

            {CATEGORIES.map((category) => {
              const listQuery = queriesByStatus[category.status];
              const count = countsQuery.data?.[category.countKey];
              const headingCount = countsQuery.isLoading
                ? null
                : (count ?? listQuery.data?.total ?? 0);

              return (
                <LibraryCategorySection
                  key={category.status}
                  status={category.status}
                  headingCount={headingCount}
                  emptyVariant={category.emptyVariant}
                  listQuery={listQuery}
                  booksById={booksById}
                  bookLoadingById={bookLoadingById}
                />
              );
            })}
          </>
        ) : null}
      </section>
    </main>
  );
}

function LibraryCategorySection({
  status,
  headingCount,
  emptyVariant,
  listQuery,
  booksById,
  bookLoadingById,
}: {
  status: ReadingStatus;
  headingCount: number | null;
  emptyVariant: 'currently-reading' | 'want-to-read' | 'read';
  listQuery: UseQueryResult<LibraryListResponse, ApiError>;
  booksById: Map<string, StoredBook | undefined>;
  bookLoadingById: Map<string, boolean>;
}) {
  const items = listQuery.data?.items ?? [];
  const label = READING_STATUS_LABELS[status];

  return (
    <section aria-labelledby={`library-category-${status}`} className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink/10 pb-3">
        <h2
          id={`library-category-${status}`}
          className="scroll-mt-24 font-display text-2xl text-ink sm:text-3xl"
        >
          {label}
        </h2>
        <p className="text-sm text-ink/55">
          {headingCount === null
            ? '…'
            : `${headingCount} book${headingCount === 1 ? '' : 's'}`}
        </p>
      </div>

      {listQuery.isLoading && !listQuery.data ? (
        <BookPageLoader
          message="Opening your bookshelf..."
          size="compact"
        />
      ) : null}

      {listQuery.isError ? (
        <div className="space-y-2 text-sm text-ink/70">
          <p>Could not load your library.</p>
          <button
            type="button"
            className="btn-ghost px-3 py-1.5 text-sm"
            onClick={() => void listQuery.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {listQuery.isSuccess && items.length === 0 ? (
        <EmptyBookshelf
          variant={emptyVariant}
          showIllustration={false}
        />
      ) : null}

      {items.length > 0 ? (
        <div className="book-discovery-grid">
          {items.map((entry) => (
            <LibraryEntryCard
              key={entry.id}
              entry={entry}
              book={booksById.get(entry.bookId)}
              bookLoading={bookLoadingById.get(entry.bookId) ?? false}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
