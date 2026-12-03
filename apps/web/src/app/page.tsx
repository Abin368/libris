'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { BookCard } from '@/components/book-card';
import { BookSection } from '@/components/book-section';
import { LandingPage } from '@/components/landing/landing-page';
import { SiteHeader } from '@/components/site-header';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { api, ApiError } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

export default function HomePage() {
  const accessToken = useAuthStore((state) => state.accessToken);

  if (!accessToken) {
    return <LandingPage />;
  }

  return <AuthenticatedHomePage />;
}

function AuthenticatedHomePage() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const discoveryGenresQuery = useGenrePreferencesStore((state) =>
    state.discoveryGenresQuery(),
  );
  const selectedGenres = useGenrePreferencesStore((state) => state.genres);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 400);
  const canSearch = debouncedSearch.length >= 2;

  const discoveryQuery = useQuery({
    queryKey: ['discovery', discoveryGenresQuery ?? 'default'],
    queryFn: () => api.discovery(discoveryGenresQuery),
    enabled: Boolean(accessToken),
  });

  const searchQuery = useQuery({
    queryKey: ['search', debouncedSearch],
    queryFn: () => api.search(debouncedSearch),
    enabled: Boolean(accessToken) && canSearch,
  });

  return (
    <main className="page-shell">
      <SiteHeader
        greeting={
          selectedGenres.length > 0
            ? `Discovering shelves for ${selectedGenres.length} interest${selectedGenres.length === 1 ? '' : 's'}`
            : 'Welcome back — explore today’s shelves'
        }
      />

      <section className="space-y-3">
        <label className="block">
          <span className="sr-only">Search books</span>
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search by title, author or ISBN"
            className="input-field rounded-xl px-4 py-3.5"
          />
        </label>
        {searchInput.trim().length > 0 && searchInput.trim().length < 2 ? (
          <p className="state-muted">Type at least 2 characters to search.</p>
        ) : null}
      </section>

      {canSearch ? (
        <section className="space-y-4">
          <h2 className="font-display text-3xl text-ink">
            Search results for “{debouncedSearch}”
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
          {searchQuery.data && searchQuery.data.books.length === 0 ? (
            <p className="state-muted">No books matched that search.</p>
          ) : null}
          {searchQuery.data && searchQuery.data.books.length > 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {searchQuery.data.books.map((book) => (
                <BookCard key={book.providerVolumeId} book={book} />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-6">
        <div>
          <h2 className="font-display text-4xl text-ink">Discover books</h2>
          <p className="mt-2 text-base text-secondary">
            Provider results stay outside your catalog until you explicitly save
            a book.
          </p>
        </div>

        {discoveryQuery.isLoading ? (
          <div className="space-y-3">
            <div className="h-7 w-48 animate-pulse rounded bg-ink/10" />
            <div className="flex gap-4 overflow-hidden">
              {Array.from({ length: 5 }).map((_, index) => (
                <div
                  key={index}
                  className="h-56 w-36 shrink-0 animate-pulse rounded-md bg-ink/10"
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
