'use client';

import Link from 'next/link';

import { BookCard } from '@/components/book-card';
import { discoveryCategoryHref } from '@/lib/discovery-categories';
import type { DiscoverySection } from '@/lib/types';

interface BookSectionProps {
  section: DiscoverySection;
}

export function BookSection({ section }: BookSectionProps) {
  const viewMoreHref = discoveryCategoryHref(section.id);

  return (
    <section className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
        <h2 className="min-w-0 font-display text-2xl text-ink sm:text-3xl">
          {section.title}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {section.status === 'unavailable' ? (
            <p className="text-sm text-amber-200 sm:text-base">
              Temporarily unavailable
            </p>
          ) : null}
          {viewMoreHref && section.status === 'ok' ? (
            <Link
              href={viewMoreHref}
              className="inline-flex min-h-10 items-center text-sm font-medium text-secondary underline-offset-4 transition hover:text-accent hover:underline"
            >
              View more
            </Link>
          ) : null}
        </div>
      </div>
      {section.status === 'unavailable' ? (
        <p className="state-panel-warning">
          This shelf could not be loaded from Google Books right now. Other
          sections may still work.
        </p>
      ) : section.books.length === 0 ? (
        <p className="state-muted">No books in this section yet.</p>
      ) : (
        <div className="book-discovery-grid">
          {section.books.map((book) => (
            <BookCard
              key={book.providerVolumeId}
              book={book}
              showPublishedDate={section.id === 'latest-releases'}
            />
          ))}
        </div>
      )}
    </section>
  );
}
