'use client';

import { BookCard } from '@/components/book-card';
import type { DiscoverySection } from '@/lib/types';

interface BookSectionProps {
  section: DiscoverySection;
}

export function BookSection({ section }: BookSectionProps) {
  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-display text-3xl text-ink">{section.title}</h2>
        {section.status === 'unavailable' ? (
          <p className="text-base text-amber-200">Temporarily unavailable</p>
        ) : null}
      </div>
      {section.status === 'unavailable' ? (
        <p className="state-panel-warning">
          This shelf could not be loaded from Google Books right now. Other
          sections may still work.
        </p>
      ) : section.books.length === 0 ? (
        <p className="state-muted">No books in this section yet.</p>
      ) : (
        <div className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2">
          {section.books.map((book) => (
            <BookCard key={book.providerVolumeId} book={book} />
          ))}
        </div>
      )}
    </section>
  );
}
