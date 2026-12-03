'use client';

import Image from 'next/image';
import { useState } from 'react';

export interface BookCoverProps {
  title: string;
  authors?: string[];
  coverImageUrl?: string | null;
  categories?: string[];
  className?: string;
  sizes?: string;
  priority?: boolean;
}

/**
 * Renders a book cover image with a designed Libris fallback when the URL is
 * missing or the image fails to load. Layout size is controlled by the parent
 * (typically `aspect-[2/3]`).
 */
export function BookCover({
  title,
  authors = [],
  coverImageUrl,
  categories = [],
  className = '',
  sizes = '200px',
  priority = false,
}: BookCoverProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(coverImageUrl) && !failed;

  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-canvas ${className}`}
      aria-label={`Cover of ${title}`}
    >
      {showImage ? (
        <Image
          src={coverImageUrl!}
          alt={`Cover of ${title}`}
          fill
          className="object-cover"
          sizes={sizes}
          unoptimized
          priority={priority}
          onError={() => setFailed(true)}
        />
      ) : (
        <BookCoverFallback
          title={title}
          authors={authors}
          categories={categories}
        />
      )}
    </div>
  );
}

export function BookCoverFallback({
  title,
  authors = [],
  categories = [],
}: {
  title: string;
  authors?: string[];
  categories?: string[];
}) {
  const authorLine =
    authors.length > 0 ? authors.slice(0, 2).join(', ') : null;
  const genre = categories[0] ?? null;

  return (
    <div className="absolute inset-0 flex flex-col justify-between bg-canvas p-3 sm:p-3.5">
      <div
        className="pointer-events-none absolute inset-0 opacity-90"
        aria-hidden
      >
        <div className="absolute -right-6 -top-8 h-28 w-28 rounded-full border border-accent/25" />
        <div className="absolute -bottom-10 -left-8 h-32 w-32 rotate-12 border border-accent/15" />
        <div className="absolute inset-y-0 left-0 w-1 bg-accent" />
        <div className="absolute inset-x-3 top-3 h-px bg-accent/35" />
        <div className="absolute inset-x-3 bottom-3 h-px bg-accent/20" />
      </div>

      <div className="relative z-10">
        <p className="font-display text-[0.65rem] uppercase tracking-[0.22em] text-accent">
          Libris
        </p>
        {genre ? (
          <p className="mt-1 line-clamp-1 text-[0.65rem] uppercase tracking-wide text-muted">
            {genre}
          </p>
        ) : null}
      </div>

      <div className="relative z-10 space-y-2">
        <h3 className="font-display text-[0.95rem] leading-snug text-ink sm:text-base">
          <span className="line-clamp-4 break-words">{title}</span>
        </h3>
        {authorLine ? (
          <p className="line-clamp-2 text-[0.7rem] leading-snug text-secondary sm:text-xs">
            {authorLine}
          </p>
        ) : null}
      </div>
    </div>
  );
}
