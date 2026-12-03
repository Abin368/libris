'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import {
  useRemoveLibraryEntry,
  useUpdateLibraryProgress,
  useUpdateLibraryStatus,
} from '@/hooks/use-library';
import { ApiError } from '@/lib/api-client';
import {
  progressPercent,
  READING_STATUS_LABELS,
  type LibraryEntry,
  type ReadingStatus,
} from '@/lib/library';
import type { StoredBook } from '@/lib/types';

const STATUS_OPTIONS: ReadingStatus[] = [
  'WANT_TO_READ',
  'CURRENTLY_READING',
  'READ',
];

interface LibraryEntryCardProps {
  entry: LibraryEntry;
  book: StoredBook | undefined;
  bookLoading: boolean;
}

export function LibraryEntryCard({
  entry,
  book,
  bookLoading,
}: LibraryEntryCardProps) {
  const updateStatus = useUpdateLibraryStatus();
  const updateProgress = useUpdateLibraryProgress();
  const removeEntry = useRemoveLibraryEntry();
  const [pageDraft, setPageDraft] = useState(String(entry.currentPage));
  const [message, setMessage] = useState<string | null>(null);

  const percent = progressPercent(
    entry.currentPage,
    entry.totalPagesSnapshot ?? book?.pageCount ?? null,
  );
  const maxPage = entry.totalPagesSnapshot ?? undefined;
  const busy =
    updateStatus.isPending ||
    updateProgress.isPending ||
    removeEntry.isPending;

  async function onStatusChange(status: ReadingStatus) {
    setMessage(null);
    try {
      await updateStatus.mutateAsync({ id: entry.id, status });
      setMessage('Status updated');
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : 'Could not update status',
      );
    }
  }

  async function onProgressSubmit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    const next = Number.parseInt(pageDraft, 10);
    if (!Number.isFinite(next) || next < 0) {
      setMessage('Enter a non-negative page number');
      return;
    }
    if (maxPage !== undefined && next > maxPage) {
      setMessage(`Page cannot exceed ${maxPage}`);
      return;
    }
    try {
      await updateProgress.mutateAsync({ id: entry.id, currentPage: next });
      setMessage('Progress saved');
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : 'Could not update progress',
      );
    }
  }

  async function onRemove() {
    setMessage(null);
    try {
      await removeEntry.mutateAsync(entry.id);
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : 'Could not remove book',
      );
    }
  }

  const title = book?.title ?? (bookLoading ? 'Loading…' : 'Unknown title');
  const authors =
    book && book.authors.length > 0
      ? book.authors.join(', ')
      : bookLoading
        ? '…'
        : 'Unknown author';

  return (
    <article className="flex flex-col gap-3 border-b border-ink/10 py-5 sm:flex-row sm:gap-5">
      <Link
        href={`/books/${encodeURIComponent(entry.bookId)}`}
        className="relative mx-auto block aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-md bg-ink/10 shadow-sm sm:mx-0"
      >
        {book?.coverImageUrl ? (
          <Image
            src={book.coverImageUrl}
            alt={`Cover of ${title}`}
            fill
            className="object-cover"
            sizes="112px"
            unoptimized
          />
        ) : (
          <div className="flex h-full items-center justify-center px-2 text-center text-xs text-ink/45">
            No cover
          </div>
        )}
      </Link>

      <div className="min-w-0 flex-1 space-y-3">
        <div>
          <Link
            href={`/books/${encodeURIComponent(entry.bookId)}`}
            className="font-display text-2xl text-ink hover:underline"
          >
            {title}
          </Link>
          <p className="mt-1 text-sm text-ink/65">{authors}</p>
          <p className="mt-2 text-xs uppercase tracking-[0.18em] text-teal">
            {READING_STATUS_LABELS[entry.status]}
          </p>
        </div>

        <div className="text-sm text-ink/70">
          {entry.totalPagesSnapshot ? (
            <p>
              Page {entry.currentPage} of {entry.totalPagesSnapshot}
              {percent !== null ? ` · ${percent}%` : ''}
            </p>
          ) : (
            <p>Page {entry.currentPage}</p>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-ink/75">
            Status
            <select
              className="mt-1 block rounded-md border border-ink/15 bg-elevated px-2 py-1.5 text-ink"
              value={entry.status}
              disabled={busy}
              onChange={(event) =>
                void onStatusChange(event.target.value as ReadingStatus)
              }
            >
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {READING_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </label>

          <form
            onSubmit={onProgressSubmit}
            className="flex flex-wrap items-end gap-2"
          >
            <label className="text-sm text-ink/75">
              Current page
              <input
                type="number"
                min={0}
                max={maxPage}
                value={pageDraft}
                disabled={busy}
                onChange={(event) => setPageDraft(event.target.value)}
                className="mt-1 block w-24 rounded-md border border-ink/15 bg-elevated px-2 py-1.5 text-ink"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md border border-ink/15 px-3 py-1.5 text-sm text-ink/80 disabled:opacity-60"
            >
              Save page
            </button>
          </form>

          <button
            type="button"
            disabled={busy}
            onClick={() => void onRemove()}
            className="rounded-md border border-ink/15 px-3 py-1.5 text-sm text-ink/70 hover:border-ink/30 disabled:opacity-60"
          >
            Remove
          </button>
        </div>

        {message ? (
          <p className="text-sm text-ink/55">{message}</p>
        ) : null}
      </div>
    </article>
  );
}
