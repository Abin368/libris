'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { BookCover } from '@/components/book-cover';
import { OverflowMenu } from '@/components/overflow-menu';
import { ReportCoverIssueDialog } from '@/components/report-cover-issue-dialog';
import { useDiscoveryInteraction } from '@/hooks/use-discovery-interaction';
import {
  useLibraryProviderVolumeIdSet,
  useSaveProviderBookToLibrary,
} from '@/hooks/use-library';
import { ApiError } from '@/lib/api-client';
import { formatReliablePublishedDate } from '@/lib/latest-releases-quality';
import type { ProviderBook } from '@/lib/types';

interface BookCardProps {
  book: ProviderBook;
  explanation?: string;
  detailHref?: string;
  /** When set, enables “Report cover issue” against a stored catalog book. */
  catalogBookId?: string;
  showReportCover?: boolean;
  /** When false, hides the compact save-to-library control (library-owned cards). */
  showSaveAction?: boolean;
  /**
   * When true, shows a reliable provider publication date (Latest Releases).
   * Never invents dates — missing/unusable provider values stay hidden.
   */
  showPublishedDate?: boolean;
}

function AddToLibraryIcon({ checked }: { checked: boolean }) {
  if (checked) {
    return (
      <svg
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
        className="h-4 w-4"
      >
        <path
          d="M16.5 5.5 8.25 14 3.5 9.4"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="h-4 w-4"
    >
      <path
        d="M10 4v12M4 10h12"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BookCard({
  book,
  explanation,
  detailHref,
  catalogBookId,
  showReportCover = true,
  showSaveAction = true,
  showPublishedDate = false,
}: BookCardProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [locallySaved, setLocallySaved] = useState(false);
  const saveMutation = useSaveProviderBookToLibrary();
  const libraryVolumes = useLibraryProviderVolumeIdSet();
  const { beginCardInteraction, endCardInteraction } =
    useDiscoveryInteraction();
  const publishedLabel = showPublishedDate
    ? formatReliablePublishedDate(book.publishedDate)
    : null;

  const inLibrary =
    locallySaved ||
    Boolean(libraryVolumes.data?.has(book.providerVolumeId));

  useEffect(() => {
    if (libraryVolumes.data?.has(book.providerVolumeId)) {
      setLocallySaved(true);
    }
  }, [book.providerVolumeId, libraryVolumes.data]);

  const href =
    detailHref ??
    `/books/provider/google-books/${encodeURIComponent(book.providerVolumeId)}`;
  const authors =
    book.authors.length > 0 ? book.authors.join(', ') : 'Unknown author';

  const canReport =
    showReportCover && Boolean(catalogBookId || book.providerVolumeId);

  function handleSave() {
    if (inLibrary || saveMutation.isPending) {
      return;
    }
    setMessage(null);
    const previousSaved = locallySaved;
    setLocallySaved(true);
    saveMutation.mutate(book.providerVolumeId, {
      onSuccess(result) {
        setLocallySaved(true);
        setMessage(
          result.alreadyInLibrary
            ? 'Already in your library'
            : 'Added to your library',
        );
      },
      onError(error) {
        setLocallySaved(previousSaved);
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
  }

  return (
    <article
      className="group flex h-full min-w-0 flex-col"
      data-discovery-interactive="true"
      onPointerEnter={beginCardInteraction}
      onPointerLeave={endCardInteraction}
      onFocusCapture={beginCardInteraction}
      onBlurCapture={endCardInteraction}
    >
      <div className="relative">
        <Link
          href={href}
          className="book-card-cover ring-border group-hover:ring-accent/50"
        >
          <div className="book-card-cover-media">
            <BookCover
              title={book.title}
              authors={book.authors}
              coverImageUrl={book.coverImageUrl}
              categories={book.categories}
              sizes="(max-width: 479px) 46vw, (max-width: 640px) 30vw, (max-width: 1024px) 22vw, 160px"
            />
          </div>
        </Link>

        {showSaveAction || canReport ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-1.5 p-1 sm:gap-2 sm:p-1.5">
            {canReport ? (
              <div className="pointer-events-auto">
                <OverflowMenu
                  label={`More actions for ${book.title}`}
                  items={[
                    {
                      id: 'report-cover',
                      label: 'Report incorrect cover',
                      onSelect: () => setReportOpen(true),
                    },
                  ]}
                />
              </div>
            ) : (
              <span aria-hidden="true" />
            )}
            {showSaveAction ? (
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  handleSave();
                }}
                disabled={saveMutation.isPending}
                aria-label={
                  inLibrary ? 'In your library' : 'Add to library'
                }
                title={inLibrary ? 'In your library' : 'Add to library'}
                aria-pressed={inLibrary}
                className={`pointer-events-auto inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md shadow-sm ring-1 backdrop-blur-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 sm:h-8 sm:w-8 ${
                  inLibrary
                    ? 'bg-accent text-canvas ring-accent/70'
                    : 'bg-canvas/85 text-ink ring-border/80 hover:bg-canvas hover:text-accent'
                }`}
              >
                {saveMutation.isPending ? (
                  <span
                    className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent"
                    aria-hidden="true"
                  />
                ) : (
                  <AddToLibraryIcon checked={inLibrary} />
                )}
              </button>
            ) : (
              <span aria-hidden="true" />
            )}
          </div>
        ) : null}
      </div>

      <div className="mt-2 flex min-h-0 flex-1 flex-col">
        <Link href={href} className="block min-h-[3.25rem] sm:min-h-[3.5rem]">
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink sm:text-base">
            {book.title}
          </h3>
          <p className="mt-1 line-clamp-1 text-xs text-secondary sm:text-sm">
            {authors}
          </p>
          {publishedLabel ? (
            <p className="mt-1 text-[0.7rem] text-secondary/90 sm:text-xs">
              {publishedLabel}
            </p>
          ) : null}
        </Link>

        <div className="mt-auto flex flex-col gap-1.5 pt-2">
          {message ? (
            <p
              className={`text-sm leading-snug ${
                message.toLowerCase().includes('fail') ||
                message.toLowerCase().includes('could not')
                  ? 'text-red-300'
                  : 'text-secondary'
              }`}
              role="status"
            >
              {message}
            </p>
          ) : null}
          {explanation ? (
            <p className="text-sm leading-snug text-secondary">{explanation}</p>
          ) : null}
        </div>
      </div>

      {canReport ? (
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
