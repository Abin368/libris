'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';

import { api, ApiError } from '@/lib/api-client';
import type { ProviderBook, StoredBook } from '@/lib/types';

type DetailBook = ProviderBook | StoredBook;

function isStoredBook(book: DetailBook): book is StoredBook {
  return 'id' in book && typeof book.id === 'string';
}

export function BookDetailView({ book }: { book: DetailBook }) {
  const [message, setMessage] = useState<string | null>(null);
  const canImport = !isStoredBook(book);
  const importMutation = useMutation({
    mutationFn: () => api.importGoogleBook(book.providerVolumeId),
    onSuccess(result) {
      setMessage(
        result.created
          ? 'Saved to Libris'
          : 'Already in your Libris catalog',
      );
    },
    onError(error) {
      setMessage(
        error instanceof ApiError ? error.message : 'Could not save this book',
      );
    },
  });

  const authors =
    book.authors.length > 0 ? book.authors.join(', ') : 'Unknown author';
  const isbn = book.isbn13 ?? book.isbn10;

  return (
    <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-[220px_1fr]">
      <div className="relative mx-auto aspect-[2/3] w-48 overflow-hidden rounded-md bg-ink/10 shadow md:mx-0 md:w-full">
        {book.coverImageUrl ? (
          <Image
            src={book.coverImageUrl}
            alt={`Cover of ${book.title}`}
            fill
            className="object-cover"
            sizes="220px"
            unoptimized
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-ink/50">
            No cover
          </div>
        )}
      </div>

      <div className="space-y-5">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-teal">
            {isStoredBook(book) ? 'In Libris catalog' : 'Google Books result'}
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
          {isStoredBook(book) ? (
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
          {canImport ? (
            <button
              type="button"
              onClick={() => {
                setMessage(null);
                importMutation.mutate();
              }}
              disabled={importMutation.isPending}
              className="rounded-md bg-teal px-4 py-2 text-sm font-medium text-paper hover:bg-teal-deep disabled:opacity-60"
            >
              {importMutation.isPending ? 'Saving…' : 'Save to Libris'}
            </button>
          ) : null}
          {message ? (
            <p className="text-sm text-ink/60">{message}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
