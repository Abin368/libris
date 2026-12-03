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
        className="relative block aspect-[2/3] overflow-hidden rounded-md bg-elevated ring-1 ring-border transition group-hover:ring-accent/40"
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
          <div className="flex h-full items-center justify-center px-3 text-center text-sm text-muted">
            No cover
          </div>
        )}
      </Link>
      <div className="space-y-1.5">
        <Link href={href} className="block">
          <h3 className="line-clamp-2 text-base font-semibold leading-snug text-ink">
            {book.title}
          </h3>
          <p className="line-clamp-1 text-sm text-secondary">{authors}</p>
          {book.publishedDate ? (
            <p className="text-sm text-muted">{book.publishedDate}</p>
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
          className="w-full rounded-md bg-accent px-2 py-2 text-sm font-semibold text-canvas transition hover:bg-accent-hover disabled:opacity-60"
        >
          {saveMutation.isPending ? 'Saving…' : 'Save to Libris'}
        </button>
        {message ? (
          <p className="text-sm leading-snug text-secondary">{message}</p>
        ) : null}
        {explanation ? (
          <p className="text-sm leading-snug text-secondary">{explanation}</p>
        ) : null}
      </div>
    </article>
  );
}
