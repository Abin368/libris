'use client';

import Link from 'next/link';
import { useState } from 'react';

import { BookCover } from '@/components/book-cover';
import { ReportCoverIssueDialog } from '@/components/report-cover-issue-dialog';
import { useSaveProviderBookToLibrary } from '@/hooks/use-library';
import { ApiError } from '@/lib/api-client';
import type { ProviderBook } from '@/lib/types';

interface BookCardProps {
  book: ProviderBook;
  explanation?: string;
  detailHref?: string;
  /** When set, enables “Report cover issue” against a stored catalog book. */
  catalogBookId?: string;
  showReportCover?: boolean;
}

export function BookCard({
  book,
  explanation,
  detailHref,
  catalogBookId,
  showReportCover = true,
}: BookCardProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const saveMutation = useSaveProviderBookToLibrary();

  const href =
    detailHref ??
    `/books/provider/google-books/${encodeURIComponent(book.providerVolumeId)}`;
  const authors =
    book.authors.length > 0 ? book.authors.join(', ') : 'Unknown author';

  return (
    <article className="group flex h-full min-w-0 flex-col">
      <Link
        href={href}
        className="relative block aspect-[2/3] overflow-hidden rounded-md bg-elevated ring-1 ring-border transition group-hover:ring-accent/40"
      >
        <BookCover
          title={book.title}
          authors={book.authors}
          coverImageUrl={book.coverImageUrl}
          categories={book.categories}
          sizes="(max-width: 640px) 45vw, (max-width: 1024px) 22vw, 160px"
        />
      </Link>

      <div className="mt-2 flex min-h-0 flex-1 flex-col">
        <Link href={href} className="block min-h-[3.5rem]">
          <h3 className="line-clamp-2 text-base font-semibold leading-snug text-ink">
            {book.title}
          </h3>
          <p className="mt-1 line-clamp-1 text-sm text-secondary">{authors}</p>
        </Link>

        <div className="mt-auto flex flex-col gap-1.5 pt-2">
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              saveMutation.mutate(book.providerVolumeId, {
                onSuccess(result) {
                  setMessage(
                    result.alreadyInLibrary
                      ? 'Already in your library'
                      : 'Added to your library',
                  );
                },
                onError(error) {
                  if (error instanceof ApiError && error.status === 502) {
                    setMessage(
                      'Catalog saved, but library add failed. Try again to finish.',
                    );
                    return;
                  }
                  setMessage(
                    error instanceof ApiError
                      ? error.message
                      : 'Could not save this book',
                  );
                },
              });
            }}
            disabled={saveMutation.isPending}
            className="w-full rounded-md bg-accent px-2 py-2 text-sm font-semibold text-canvas transition hover:bg-accent-hover disabled:opacity-60"
          >
            {saveMutation.isPending ? 'Saving…' : 'Save to Libris'}
          </button>

          {showReportCover ? (
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="w-full rounded-md border border-border px-2 py-1.5 text-xs font-medium text-secondary transition hover:border-accent/40 hover:text-ink"
            >
              Report cover issue
            </button>
          ) : null}

          {message ? (
            <p className="text-sm leading-snug text-secondary">{message}</p>
          ) : null}
          {explanation ? (
            <p className="text-sm leading-snug text-secondary">{explanation}</p>
          ) : null}
        </div>
      </div>

      {showReportCover ? (
        <ReportCoverIssueDialog
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          bookTitle={book.title}
          catalogBookId={catalogBookId}
          providerVolumeId={book.providerVolumeId}
        />
      ) : null}
    </article>
  );
}
