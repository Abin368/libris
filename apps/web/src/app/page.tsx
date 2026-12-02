'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { BookCard } from '@/components/book-card';
import { BookSection } from '@/components/book-section';
import { SiteHeader } from '@/components/site-header';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { api, ApiError } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

export default function HomePage() {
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
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8">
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
            className="w-full rounded-xl border border-ink/10 bg-white/80 px-4 py-3 text-base shadow-sm outline-none ring-teal/30 placeholder:text-ink/40 focus:ring-2"
          />
        </label>
        {searchInput.trim().length > 0 && searchInput.trim().length < 2 ? (
          <p className="text-sm text-ink/55">Type at least 2 characters to search.</p>
        ) : null}
      </section>

      {canSearch ? (
        <section className="space-y-4">
          <h2 className="font-display text-2xl text-ink">
            Search results for “{debouncedSearch}”
          </h2>
          {searchQuery.isLoading ? (
            <p className="text-sm text-ink/60">Searching Google Books…</p>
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
            <p className="text-sm text-ink/55">No books matched that search.</p>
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
          <h2 className="font-display text-3xl text-ink">Discover books</h2>
          <p className="mt-1 text-sm text-ink/60">
            Provider results stay outside your catalog until you explicitly save
            a book.
          </p>
        </div>

        {discoveryQuery.isLoading ? (
          <div className="space-y-3">
            <div className="h-6 w-48 animate-pulse rounded bg-ink/10" />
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
          <p className="text-sm text-ink/55">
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
    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
      <p>{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 font-medium underline underline-offset-2"
      >
        Retry
      </button>
    </div>
  );
}
