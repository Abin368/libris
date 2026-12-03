'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

import { useSaveProviderBookToLibrary } from '@/hooks/use-library';
import { ApiError } from '@/lib/api-client';
import type { ProviderBook } from '@/lib/types';

interface BookCardProps {
  book: ProviderBook;
  explanation?: string;
  detailHref?: string;
}

export function BookCard({ book, explanation, detailHref }: BookCardProps) {
  const [message, setMessage] = useState<string | null>(null);
  const saveMutation = useSaveProviderBookToLibrary();

  const href =
    detailHref ??
    `/books/provider/google-books/${encodeURIComponent(book.providerVolumeId)}`;
  const authors =
    book.authors.length > 0 ? book.authors.join(', ') : 'Unknown author';

  return (
    <article className="group flex w-[9.5rem] shrink-0 flex-col gap-2 sm:w-40">
      <Link
        href={href}
        className="relative block aspect-[2/3] overflow-hidden rounded-md bg-ink/10 shadow-sm transition group-hover:shadow-md"
      >
        {book.coverImageUrl ? (
          <Image
            src={book.coverImageUrl}
            alt={`Cover of ${book.title}`}
            fill
            className="object-cover"
            sizes="160px"
            unoptimized
          />
        ) : (
          <div className="flex h-full items-center justify-center px-3 text-center text-xs text-ink/50">
            No cover
          </div>
        )}
      </Link>
      <div className="space-y-1">
        <Link href={href} className="block">
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
            {book.title}
          </h3>
          <p className="line-clamp-1 text-xs text-ink/60">{authors}</p>
          {book.publishedDate ? (
            <p className="text-xs text-ink/45">{book.publishedDate}</p>
          ) : null}
        </Link>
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
          className="w-full rounded-md bg-teal px-2 py-1.5 text-xs font-medium text-paper transition hover:bg-teal-deep disabled:opacity-60"
        >
          {saveMutation.isPending ? 'Saving…' : 'Save to Libris'}
        </button>
        {message ? (
          <p className="text-[11px] leading-snug text-ink/55">{message}</p>
        ) : null}
        {explanation ? (
          <p className="text-[11px] leading-snug text-ink/55">{explanation}</p>
        ) : null}
      </div>
    </article>
  );
}
