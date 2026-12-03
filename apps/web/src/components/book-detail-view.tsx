'use client';

import Link from 'next/link';
import { useState } from 'react';

import { BookCover } from '@/components/book-cover';
import { RecommendationItemCard } from '@/components/recommendation-item-card';
import { ReportCoverIssueDialog } from '@/components/report-cover-issue-dialog';
import { BookReviewsSection } from '@/components/reviews/book-reviews-section';
import { useRecommendationsSimilar } from '@/hooks/use-recommendations';
import {
  useAddToLibrary,
  useLibraryEntryForBook,
  useRemoveLibraryEntry,
  useSaveProviderBookToLibrary,
  useUpdateLibraryStatus,
} from '@/hooks/use-library';
import { useCatalogBookIdForProvider } from '@/hooks/use-reviews';
import { ApiError } from '@/lib/api-client';
import {
  READING_STATUS_LABELS,
  type ReadingStatus,
} from '@/lib/library';
import type { ProviderBook, StoredBook } from '@/lib/types';

type DetailBook = ProviderBook | StoredBook;

function isStoredBook(book: DetailBook): book is StoredBook {
  return 'id' in book && typeof book.id === 'string';
}

const STATUS_OPTIONS: ReadingStatus[] = [
  'WANT_TO_READ',
  'CURRENTLY_READING',
  'READ',
];

export function BookDetailView({ book }: { book: DetailBook }) {
  const [message, setMessage] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const stored = isStoredBook(book);
  const libraryQuery = useLibraryEntryForBook(stored ? book.id : undefined);
  const saveProvider = useSaveProviderBookToLibrary();
  const addStored = useAddToLibrary();
  const updateStatus = useUpdateLibraryStatus();
  const removeEntry = useRemoveLibraryEntry();
  const providerCatalog = useCatalogBookIdForProvider(
    stored ? undefined : book.providerVolumeId,
  );
  const catalogBookId = stored ? book.id : providerCatalog.data;
  const similarQuery = useRecommendationsSimilar(stored ? book.id : undefined, {
    limit: 8,
    offset: 0,
  });

  const authors =
    book.authors.length > 0 ? book.authors.join(', ') : 'Unknown author';
  const isbn = book.isbn13 ?? book.isbn10;
  const libraryEntry = libraryQuery.data;
  const inLibrary = Boolean(libraryEntry);
  const busy =
    saveProvider.isPending ||
    addStored.isPending ||
    updateStatus.isPending ||
    removeEntry.isPending;

  async function handleSaveProvider() {
    setMessage(null);
    try {
      const result = await saveProvider.mutateAsync(book.providerVolumeId);
      setMessage(
        result.alreadyInLibrary
          ? 'Already in your library'
          : 'Added to your library',
      );
    } catch (error) {
      if (error instanceof ApiError && error.status >= 500) {
        setMessage(
          'Catalog may already hold this book, but adding to your library failed. Try again.',
        );
        return;
      }
      setMessage(
        error instanceof ApiError ? error.message : 'Could not save this book',
      );
    }
  }

  async function handleAddStored() {
    if (!stored) {
      return;
    }
    setMessage(null);
    try {
      await addStored.mutateAsync(book.id);
      setMessage('Added to your library');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setMessage('Already in your library');
        return;
      }
      setMessage(
        error instanceof ApiError ? error.message : 'Could not add this book',
      );
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-[220px_1fr]">
      <div className="relative mx-auto aspect-[2/3] w-48 overflow-hidden rounded-md bg-elevated shadow ring-1 ring-border md:mx-0 md:w-full">
        <BookCover
          title={book.title}
          authors={book.authors}
          coverImageUrl={book.coverImageUrl}
          categories={book.categories}
          sizes="220px"
          priority
        />
      </div>

      <div className="space-y-5">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-teal">
            {stored
              ? inLibrary
                ? 'In your library'
                : 'In Libris catalog'
              : 'Google Books result'}
          </p>
          <h1 className="mt-2 font-display text-4xl text-ink">{book.title}</h1>
          <p className="mt-2 text-ink/70">{authors}</p>
        </div>

        <dl className="grid gap-2 text-sm text-ink/75 sm:grid-cols-2">
          {book.publisher ? (
            <div>
              <dt className="font-medium text-ink">Publisher</dt>
              <dd>{book.publisher}</dd>
            </div>
          ) : null}
          {book.publishedDate ? (
            <div>
              <dt className="font-medium text-ink">Published</dt>
              <dd>{book.publishedDate}</dd>
            </div>
          ) : null}
          {book.pageCount ? (
            <div>
              <dt className="font-medium text-ink">Pages</dt>
              <dd>{book.pageCount}</dd>
            </div>
          ) : null}
          {isbn ? (
            <div>
              <dt className="font-medium text-ink">ISBN</dt>
              <dd>{isbn}</dd>
            </div>
          ) : null}
          {book.categories.length > 0 ? (
            <div className="sm:col-span-2">
              <dt className="font-medium text-ink">Categories</dt>
              <dd>{book.categories.join(' · ')}</dd>
            </div>
          ) : null}
          {stored ? (
            <div className="sm:col-span-2">
              <dt className="font-medium text-ink">Libris ID</dt>
              <dd className="font-mono text-xs">{book.id}</dd>
            </div>
          ) : (
            <div className="sm:col-span-2">
              <dt className="font-medium text-ink">Provider volume ID</dt>
              <dd className="font-mono text-xs">{book.providerVolumeId}</dd>
            </div>
          )}
        </dl>

        {book.description ? (
          <div className="prose prose-sm max-w-none text-ink/80">
            <h2 className="font-display text-xl text-ink">About</h2>
            <p className="whitespace-pre-wrap leading-relaxed">
              {book.description}
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="rounded-md border border-ink/15 px-4 py-2 text-sm text-ink/80"
          >
            Back to home
          </Link>
          <Link
            href="/library"
            className="rounded-md border border-ink/15 px-4 py-2 text-sm text-ink/80"
          >
            My Library
          </Link>

          {!stored ? (
            <button
              type="button"
              onClick={() => void handleSaveProvider()}
              disabled={busy}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-canvas hover:bg-accent-hover disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save to Libris'}
            </button>
          ) : null}

          {stored && !inLibrary ? (
            <button
              type="button"
              onClick={() => void handleAddStored()}
              disabled={busy || libraryQuery.isLoading}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-canvas hover:bg-accent-hover disabled:opacity-60"
            >
              {busy ? 'Adding…' : 'Add to My Library'}
            </button>
          ) : null}

          {libraryEntry ? (
            <>
              <label className="text-sm text-ink/75">
                Status
                <select
                  className="ml-2 rounded-md border border-ink/15 bg-elevated px-2 py-1.5"
                  value={libraryEntry.status}
                  disabled={busy}
                  onChange={(event) => {
                    setMessage(null);
                    void updateStatus
                      .mutateAsync({
                        id: libraryEntry.id,
                        status: event.target.value as ReadingStatus,
                      })
                      .then(() => setMessage('Status updated'))
                      .catch((error: unknown) =>
                        setMessage(
                          error instanceof ApiError
                            ? error.message
                            : 'Could not update status',
                        ),
                      );
                  }}
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {READING_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMessage(null);
                  void removeEntry
                    .mutateAsync(libraryEntry.id)
                    .then(() => setMessage('Removed from your library'))
                    .catch((error: unknown) =>
                      setMessage(
                        error instanceof ApiError
                          ? error.message
                          : 'Could not remove book',
                      ),
                    );
                }}
                className="rounded-md border border-ink/15 px-4 py-2 text-sm text-ink/70 disabled:opacity-60"
              >
                Remove from library
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="rounded-md border border-border px-4 py-2 text-sm text-secondary transition hover:border-accent/40 hover:text-ink"
          >
            Report cover issue
          </button>

          {message ? (
            <p className="text-sm text-ink/60">{message}</p>
          ) : null}
        </div>
      </div>

      <ReportCoverIssueDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        bookTitle={book.title}
        catalogBookId={stored ? book.id : catalogBookId ?? undefined}
        providerVolumeId={stored ? undefined : book.providerVolumeId}
      />

      {stored ? (
        <section className="space-y-3 md:col-span-2">
          <h2 className="font-display text-2xl text-ink">You might also like</h2>
          {similarQuery.isLoading ? (
            <p className="text-sm text-ink/60">Loading suggestions…</p>
          ) : null}
          {similarQuery.isError ? (
            <p className="text-sm text-ink/55">
              Suggestions are unavailable right now.
            </p>
          ) : null}
          {similarQuery.data && similarQuery.data.items.length === 0 ? (
            <p className="text-sm text-ink/55">No similar titles yet.</p>
          ) : null}
          {similarQuery.data && similarQuery.data.items.length > 0 ? (
            <div className="book-discovery-grid">
              {similarQuery.data.items.map((item) => (
                <RecommendationItemCard key={item.id} item={item} />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="md:col-span-2">
        <BookReviewsSection
          catalogBookId={catalogBookId}
          resolvingCatalog={!stored && providerCatalog.isLoading}
          catalogError={
            !stored && providerCatalog.isError
              ? providerCatalog.error instanceof ApiError
                ? providerCatalog.error.message
                : 'Could not resolve this book in the Libris catalog'
              : null
          }
          onRetryCatalog={
            !stored
              ? () => {
                  void providerCatalog.refetch();
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}
