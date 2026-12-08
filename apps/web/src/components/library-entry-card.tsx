'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { BookCover } from '@/components/book-cover';
import { OverflowMenu } from '@/components/overflow-menu';
import { ReportCoverIssueDialog } from '@/components/report-cover-issue-dialog';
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
  const [progressOpen, setProgressOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    setPageDraft(String(entry.currentPage));
  }, [entry.currentPage]);

  const percent = progressPercent(
    entry.currentPage,
    entry.totalPagesSnapshot ?? book?.pageCount ?? null,
  );
  const maxPage = entry.totalPagesSnapshot ?? undefined;
  const busy =
    updateStatus.isPending ||
    updateProgress.isPending ||
    removeEntry.isPending;
  const isReading = entry.status === 'CURRENTLY_READING';

  async function onStatusChange(status: ReadingStatus) {
    if (status === entry.status) {
      return;
    }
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
      setProgressOpen(false);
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

  const href = `/books/${encodeURIComponent(entry.bookId)}`;

  const overflowItems = [
    ...(isReading
      ? [
          {
            id: 'update-progress',
            label: progressOpen ? 'Hide progress editor' : 'Update progress',
            onSelect: () => {
              setProgressOpen((value) => !value);
            },
          },
        ]
      : []),
    ...STATUS_OPTIONS.filter((status) => status !== entry.status).map(
      (status) => ({
        id: `status-${status}`,
        label:
          status === 'READ'
            ? 'Mark as read'
            : `Move to ${READING_STATUS_LABELS[status].toLowerCase()}`,
        onSelect: () => {
          if (!busy) {
            void onStatusChange(status);
          }
        },
      }),
    ),
    {
      id: 'report-cover',
      label: 'Report incorrect cover',
      onSelect: () => {
        setReportOpen(true);
      },
    },
    {
      id: 'remove',
      label: 'Remove from library',
      onSelect: () => {
        if (!busy) {
          void onRemove();
        }
      },
    },
  ];

  return (
    <article className="group flex h-full min-w-0 flex-col">
      <div className="relative">
        <Link
          href={href}
          className="book-card-cover ring-border group-hover:ring-accent/50"
        >
          <div className="book-card-cover-media">
            <BookCover
              title={title}
              authors={book?.authors}
              coverImageUrl={book?.coverImageUrl}
              categories={book?.categories}
              sizes="(max-width: 640px) 45vw, (max-width: 1024px) 22vw, 160px"
            />
          </div>
        </Link>

        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-end p-1.5">
          <div className="pointer-events-auto">
            <OverflowMenu
              label={`More actions for ${title}`}
              items={overflowItems}
            />
          </div>
        </div>
      </div>

      <div className="mt-2 flex min-h-0 flex-1 flex-col">
        <Link href={href} className="block min-h-[3.5rem]">
          <h3 className="line-clamp-2 text-base font-semibold leading-snug text-ink">
            {title}
          </h3>
          <p className="mt-1 line-clamp-1 text-sm text-secondary">{authors}</p>
        </Link>

        <div className="mt-auto flex flex-col gap-1.5 pt-2">
          {isReading ? (
            <div className="space-y-1.5">
              <ReadingProgressBar
                percent={percent}
                currentPage={entry.currentPage}
                totalPages={entry.totalPagesSnapshot}
              />
              {progressOpen ? (
                <form
                  onSubmit={onProgressSubmit}
                  className="flex flex-wrap items-end gap-2"
                >
                  <label className="text-xs text-ink/70">
                    Page
                    <input
                      type="number"
                      min={0}
                      max={maxPage}
                      value={pageDraft}
                      disabled={busy}
                      onChange={(event) => setPageDraft(event.target.value)}
                      className="input-field mt-1 block w-20 px-2 py-1.5 text-sm"
                      aria-label="Current page"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-ghost px-2.5 py-1.5 text-sm"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setProgressOpen(true)}
                  className="btn-ghost self-start px-2.5 py-1.5 text-sm"
                >
                  Update progress
                </button>
              )}
            </div>
          ) : null}

          {entry.status === 'WANT_TO_READ' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onStatusChange('CURRENTLY_READING')}
              className="btn-ghost self-start px-2.5 py-1.5 text-sm"
            >
              Start reading
            </button>
          ) : null}

          {message ? (
            <p
              className={`text-sm leading-snug ${
                message.toLowerCase().includes('fail') ||
                message.toLowerCase().includes('could not') ||
                message.toLowerCase().includes('exceed') ||
                message.toLowerCase().includes('enter')
                  ? 'text-red-300'
                  : 'text-secondary'
              }`}
              role="status"
            >
              {message}
            </p>
          ) : null}
        </div>
      </div>

      <ReportCoverIssueDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        bookTitle={title}
        catalogBookId={entry.bookId}
        providerVolumeId={book?.providerVolumeId}
      />
    </article>
  );
}

export function ReadingProgressBar({
  percent,
  currentPage,
  totalPages,
}: {
  percent: number | null;
  currentPage: number;
  totalPages: number | null;
}) {
  const value = percent ?? 0;
  const previousPercent = useRef<number | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const label =
    percent !== null
      ? `${percent}% complete`
      : totalPages
        ? `Page ${currentPage} of ${totalPages}`
        : `Page ${currentPage}`;

  useEffect(() => {
    const previous = previousPercent.current;
    if (
      percent === 100 &&
      previous !== null &&
      previous < 100
    ) {
      setCelebrate(true);
    }
    if (percent !== null) {
      previousPercent.current = percent;
    }
  }, [percent]);

  useEffect(() => {
    if (!celebrate) {
      return;
    }
    const timer = window.setTimeout(() => setCelebrate(false), 950);
    return () => window.clearTimeout(timer);
  }, [celebrate]);

  return (
    <div className="relative space-y-1">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        aria-valuetext={label}
        aria-label="Reading progress"
        className="h-1.5 overflow-hidden rounded-full bg-ink/15"
      >
        <div
          className="reading-progress-fill h-full rounded-full bg-accent"
          style={{ width: `${value}%` }}
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-secondary">{label}</p>
        {celebrate ? (
          <p
            className="reading-progress-celebrate relative text-xs font-medium text-accent"
            aria-live="polite"
          >
            <span
              className="reading-progress-spark pointer-events-none absolute -left-3 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-accent"
              aria-hidden="true"
            />
            Finished
          </p>
        ) : null}
      </div>
    </div>
  );
}
