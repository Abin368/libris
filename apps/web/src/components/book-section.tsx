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
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-3xl text-ink">{section.title}</h2>
        <div className="flex flex-wrap items-center gap-3">
          {section.status === 'unavailable' ? (
            <p className="text-base text-amber-200">Temporarily unavailable</p>
          ) : null}
          {viewMoreHref && section.status === 'ok' ? (
            <Link
              href={viewMoreHref}
              className="text-sm font-medium text-secondary underline-offset-4 transition hover:text-accent hover:underline"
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
