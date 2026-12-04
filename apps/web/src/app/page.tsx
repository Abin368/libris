'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { BookCard } from '@/components/book-card';
import { BookSection } from '@/components/book-section';
import { LandingPage } from '@/components/landing/landing-page';
import { SiteHeader } from '@/components/site-header';
import { DiscoveryInteractionProvider } from '@/hooks/use-discovery-interaction';
import { useDiscoveryShelves } from '@/hooks/use-discovery-shelves';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { api, ApiError } from '@/lib/api-client';
import { classifySearchQuery } from '@/lib/isbn';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

export default function HomePage() {
  const accessToken = useAuthStore((state) => state.accessToken);

  if (!accessToken) {
    return <LandingPage />;
  }

  return (
    <DiscoveryInteractionProvider>
      <AuthenticatedHomePage />
    </DiscoveryInteractionProvider>
  );
}

function AuthenticatedHomePage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const discoveryGenresQuery = useGenrePreferencesStore((state) =>
    state.discoveryGenresQuery(),
  );
  const selectedGenres = useGenrePreferencesStore((state) => state.genres);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 400);
  const searchClassification = useMemo(
    () => classifySearchQuery(debouncedSearch),
    [debouncedSearch],
  );
  const canSearch = searchClassification.displayQuery.length >= 2;

  const discoveryQuery = useDiscoveryShelves(discoveryGenresQuery);

  const searchQuery = useQuery({
    queryKey: ['search', searchClassification.apiQuery],
    queryFn: () => api.search(searchClassification.apiQuery),
    enabled: Boolean(accessToken) && canSearch,
  });

  const showEmpty =
    searchQuery.data !== undefined && searchQuery.data.books.length === 0;

  return (
    <main className="page-shell-wide">
      <SiteHeader
        greeting={
          selectedGenres.length > 0
            ? `Discovering books for ${selectedGenres.length} interest${selectedGenres.length === 1 ? '' : 's'}`
            : 'Welcome back — explore today’s books'
        }
      />

      <section className="space-y-3">
        <label className="block">
          <span className="sr-only">Search books</span>
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search by title, author or ISBN"
            className="input-field rounded-xl px-4 py-3 text-base sm:py-3.5"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        {searchInput.trim().length > 0 && searchInput.trim().length < 2 ? (
          <p className="state-muted">Type at least 2 characters to search.</p>
        ) : null}
        {canSearch && searchClassification.kind === 'invalid-isbn' ? (
          <p className="state-muted" role="status">
            That does not look like a valid ISBN-10 or ISBN-13. Check the digits,
            or keep searching by title or author — ISBN is optional.
          </p>
        ) : null}
      </section>

      {canSearch ? (
        <section className="space-y-4">
          <h2 className="font-display text-2xl text-ink sm:text-3xl">
            Search results for “{searchClassification.displayQuery}”
          </h2>
          {searchQuery.isLoading ? (
            <p className="state-muted">Searching Google Books…</p>
          ) : null}
          {searchQuery.isError ? (
            <ErrorPanel
              message={
                searchQuery.error instanceof ApiError
                  ? searchQuery.error.message
                  : 'Search failed'
              }
              onRetry={() => void searchQuery.refetch()}
            />
          ) : null}
          {showEmpty ? (
            <SearchEmptyState kind={searchClassification.kind} />
          ) : null}
          {searchQuery.data && searchQuery.data.books.length > 0 ? (
            <div className="book-discovery-grid">
              {searchQuery.data.books.map((book) => (
                <BookCard key={book.providerVolumeId} book={book} />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-5 sm:space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-3xl text-ink sm:text-4xl">
              Discover books
            </h2>
            <p className="mt-2 max-w-3xl text-sm text-secondary sm:text-base">
              Browse latest releases, popular titles ranked from Google Books
              ratings, and genre shelves. Provider results stay outside your
              catalog until you explicitly save a book.
            </p>
          </div>
          {discoveryQuery.isRefreshing ? (
            <p
              className="state-muted shrink-0 text-sm"
              role="status"
              aria-live="polite"
            >
              Refreshing shelves…
            </p>
          ) : null}
        </div>

        {discoveryQuery.isLoading ? (
          <div className="space-y-3">
            <div className="h-7 w-48 animate-pulse rounded bg-ink/10" />
            <div className="book-discovery-grid">
              {Array.from({ length: 7 }).map((_, index) => (
                <div
                  key={index}
                  className="aspect-[2/3] animate-pulse rounded-md bg-ink/10"
                />
              ))}
            </div>
          </div>
        ) : null}

        {discoveryQuery.isError ? (
          <ErrorPanel
            message={
              discoveryQuery.error instanceof ApiError
                ? discoveryQuery.error.message
                : 'Discovery failed'
            }
            onRetry={() => void discoveryQuery.refetch()}
          />
        ) : null}

        {discoveryQuery.data && discoveryQuery.data.sections.length === 0 ? (
          <p className="state-muted">
            No discovery sections matched your interests. Try updating interests
            or leave them empty for the default shelves.
          </p>
        ) : null}

        {discoveryQuery.data?.sections.map((section) => (
          <BookSection key={section.id} section={section} />
        ))}
      </section>
    </main>
  );
}

function SearchEmptyState({
  kind,
}: {
  kind: 'text' | 'isbn' | 'invalid-isbn';
}) {
  if (kind === 'isbn') {
    return (
      <div className="space-y-2" role="status">
        <p className="state-muted">
          No books matched that ISBN in Google Books. An ISBN identifies a
          specific edition, but a match is not guaranteed for every number.
        </p>
      </div>
    );
  }

  if (kind === 'invalid-isbn') {
    return (
      <div className="space-y-2" role="status">
        <p className="state-muted">
          No books matched that search. If you meant an ISBN, double-check the
          ISBN-10 or ISBN-13 digits — an ISBN identifies a specific book edition.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2" role="status">
      <p className="state-muted">
        We couldn&apos;t find a matching book. Try searching with its ISBN-10 or
        ISBN-13 for a more accurate result.
      </p>
      <p className="state-muted text-sm">
        An ISBN identifies a specific book edition. Title and author search still
        work — ISBN is optional and does not guarantee a result.
      </p>
    </div>
  );
}

function ErrorPanel({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="state-panel-error">
      <p>{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 font-semibold text-accent underline underline-offset-2 hover:text-accent-hover"
      >
        Retry
      </button>
    </div>
  );
}
