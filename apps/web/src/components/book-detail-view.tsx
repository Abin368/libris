'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { BookCover } from '@/components/book-cover';
import { PageBackButton } from '@/components/page-back-button';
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
import { htmlDescriptionToParagraphs } from '@/lib/plain-text';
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
  const descriptionParagraphs = useMemo(
    () => htmlDescriptionToParagraphs(book.description),
    [book.description],
  );
  const libraryEntry = libraryQuery.data;
  const inLibrary = Boolean(libraryEntry);
  const busy =
    saveProvider.isPending ||
    addStored.isPending ||
    updateStatus.isPending ||
    removeEntry.isPending;

  const sourceLabel = stored
    ? inLibrary
      ? 'In your library'
      : 'In Libris catalog'
    : 'Google Books result';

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
    <div className="w-full space-y-10">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <PageBackButton fallbackHref="/" label="Go back to previous page" />
        <p className="min-w-0 truncate text-sm text-secondary">
          <Link href="/" className="nav-link">
            Discover
          </Link>
          <span aria-hidden="true"> / </span>
          <span className="text-ink">Book</span>
        </p>
      </div>

      <section className="grid w-full items-start gap-6 sm:gap-8 md:grid-cols-[minmax(11rem,15rem)_minmax(0,1fr)] md:gap-10 lg:grid-cols-[minmax(14rem,18rem)_minmax(0,1fr)] lg:gap-12 xl:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]">
        <div className="book-detail-enter-cover relative mx-auto aspect-[2/3] w-full max-w-[13.5rem] overflow-hidden rounded-xl bg-elevated shadow-lg ring-1 ring-border sm:max-w-[15rem] md:mx-0 md:max-w-none">
          <BookCover
            title={book.title}
            authors={book.authors}
            coverImageUrl={book.coverImageUrl}
            categories={book.categories}
            sizes="(max-width: 768px) 216px, 320px"
            priority
          />
        </div>

        <div className="book-detail-enter-meta min-w-0 space-y-5 sm:space-y-7">
          <div className="space-y-2.5 text-center sm:space-y-3 md:text-left">
            <p className="text-xs font-medium uppercase tracking-[0.22em] text-accent">
              {sourceLabel}
            </p>
            <h1 className="font-display text-3xl leading-tight text-ink sm:text-4xl lg:text-5xl">
              {book.title}
            </h1>
            <p className="text-base text-secondary sm:text-lg">{authors}</p>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {book.publisher ? (
              <div className="rounded-xl border border-border bg-surface/70 px-4 py-3">
                <dt className="text-xs uppercase tracking-wide text-muted">
                  Publisher
                </dt>
                <dd className="mt-1 text-sm text-ink">{book.publisher}</dd>
              </div>
            ) : null}
            {book.publishedDate ? (
              <div className="rounded-xl border border-border bg-surface/70 px-4 py-3">
                <dt className="text-xs uppercase tracking-wide text-muted">
                  Published
                </dt>
                <dd className="mt-1 text-sm text-ink">{book.publishedDate}</dd>
              </div>
            ) : null}
            {book.pageCount ? (
              <div className="rounded-xl border border-border bg-surface/70 px-4 py-3">
                <dt className="text-xs uppercase tracking-wide text-muted">
                  Pages
                </dt>
                <dd className="mt-1 text-sm text-ink">{book.pageCount}</dd>
              </div>
            ) : null}
            {isbn ? (
              <div className="rounded-xl border border-border bg-surface/70 px-4 py-3">
                <dt className="text-xs uppercase tracking-wide text-muted">
                  ISBN
                </dt>
                <dd className="mt-1 font-mono text-sm text-ink">{isbn}</dd>
              </div>
            ) : null}
            {book.categories.length > 0 ? (
              <div className="rounded-xl border border-border bg-surface/70 px-4 py-3 sm:col-span-2 xl:col-span-4">
                <dt className="text-xs uppercase tracking-wide text-muted">
                  Categories
                </dt>
                <dd className="mt-2 flex flex-wrap gap-2">
                  {book.categories.map((category) => (
                    <span
                      key={category}
                      className="rounded-md border border-border bg-elevated px-2.5 py-1 text-xs text-secondary"
                    >
                      {category}
                    </span>
                  ))}
                </dd>
              </div>
            ) : null}
          </dl>

          {descriptionParagraphs.length > 0 ? (
            <section className="space-y-3 border-t border-border pt-6">
              <h2 className="font-display text-2xl text-ink">About</h2>
              <div className="columns-1 gap-8 text-base leading-relaxed text-secondary xl:columns-2">
                {descriptionParagraphs.map((paragraph, index) => (
                  <p key={index} className="mb-4 break-inside-avoid">
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ) : null}

          <div className="flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:flex-wrap sm:items-center">
            <Link href="/library" className="btn-ghost w-full sm:w-auto">
              My Library
            </Link>

            {!stored ? (
              <button
                type="button"
                onClick={() => void handleSaveProvider()}
                disabled={busy}
                className="btn-primary w-full sm:w-auto"
              >
                {busy ? 'Saving…' : 'Save to Libris'}
              </button>
            ) : null}

            {stored && !inLibrary ? (
              <button
                type="button"
                onClick={() => void handleAddStored()}
                disabled={busy || libraryQuery.isLoading}
                className="btn-primary w-full sm:w-auto"
              >
                {busy ? 'Adding…' : 'Add to My Library'}
              </button>
            ) : null}

            {libraryEntry ? (
              <>
                <label className="flex w-full flex-col gap-2 text-sm text-secondary sm:w-auto sm:flex-row sm:items-center">
                  <span>Status</span>
                  <select
                    className="min-h-11 rounded-lg border border-border bg-elevated px-3 py-2 text-ink outline-none transition focus:border-accent"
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
                  className="btn-ghost w-full sm:w-auto"
                >
                  Remove from library
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="btn-ghost w-full sm:w-auto"
            >
              Report incorrect cover
            </button>

            {message ? (
              <p className="w-full text-sm text-secondary sm:w-auto">{message}</p>
            ) : null}
          </div>
        </div>
      </section>

      {stored ? (
        <section className="space-y-4 border-t border-border pt-8">
          <h2 className="font-display text-3xl text-ink">You might also like</h2>
          {similarQuery.isLoading ? (
            <p className="state-muted">Loading suggestions…</p>
          ) : null}
          {similarQuery.isError ? (
            <p className="state-muted">
              Suggestions are unavailable right now.
            </p>
          ) : null}
          {similarQuery.data && similarQuery.data.items.length === 0 ? (
            <p className="state-muted">No similar titles yet.</p>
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

      <ReportCoverIssueDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        bookTitle={book.title}
        catalogBookId={stored ? book.id : catalogBookId ?? undefined}
        providerVolumeId={stored ? undefined : book.providerVolumeId}
      />
    </div>
  );
}
