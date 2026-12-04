'use client';

import Image from 'next/image';
import { useEffect, useState, type SyntheticEvent } from 'react';

import {
  googleBooksSafeCoverUrl,
  googleBooksSharperCoverUrl,
  isUsableCoverAspect,
} from '@/lib/google-books-cover';

export interface BookCoverProps {
  title: string;
  authors?: string[];
  coverImageUrl?: string | null;
  categories?: string[];
  className?: string;
  sizes?: string;
  priority?: boolean;
  /** When false, keep the provided Google cover zoom (needed when zoom=2 is a blank proof). */
  sharpenGoogleCover?: boolean;
}

/**
 * Renders a book cover image with a designed Libris fallback when the URL is
 * missing or the image fails to load. Layout size is controlled by the parent
 * (typically `aspect-[2/3]`).
 *
 * Search/list covers are often soft (zoom=1). We prefer zoom=2 for clarity.
 * Google sometimes returns a ~575×92 title strip at higher zoom levels
 * (HTTP 200). object-cover then crops that into illegible letter fragments or
 * a blank white panel. When that happens we retry zoom=1, then fall back.
 */
export function BookCover({
  title,
  authors = [],
  coverImageUrl,
  categories = [],
  className = '',
  sizes = '200px',
  priority = false,
  sharpenGoogleCover = true,
}: BookCoverProps) {
  const [activeUrl, setActiveUrl] = useState<string | null>(() =>
    coverImageUrl
      ? sharpenGoogleCover
        ? googleBooksSharperCoverUrl(coverImageUrl)
        : coverImageUrl
      : null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveUrl(
      coverImageUrl
        ? sharpenGoogleCover
          ? googleBooksSharperCoverUrl(coverImageUrl)
          : coverImageUrl
        : null,
    );
    setFailed(false);
  }, [coverImageUrl, sharpenGoogleCover]);

  const showImage = Boolean(activeUrl) && !failed;

  function handleImageLoad(event: SyntheticEvent<HTMLImageElement>) {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    if (isUsableCoverAspect(naturalWidth, naturalHeight)) {
      return;
    }
    const safer = activeUrl ? googleBooksSafeCoverUrl(activeUrl) : null;
    if (safer && safer !== activeUrl) {
      setActiveUrl(safer);
      return;
    }
    setFailed(true);
  }

  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-canvas ${className}`}
      aria-label={`Cover of ${title}`}
    >
      {showImage ? (
        <Image
          key={activeUrl}
          src={activeUrl!}
          alt={`Cover of ${title}`}
          fill
          className="object-cover"
          sizes={sizes}
          unoptimized
          priority={priority}
          onLoad={handleImageLoad}
          onError={() => {
            const safer = activeUrl ? googleBooksSafeCoverUrl(activeUrl) : null;
            if (safer && safer !== activeUrl) {
              setActiveUrl(safer);
              return;
            }
            setFailed(true);
          }}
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
