'use client';

import { BookCard } from '@/components/book-card';
import type { DiscoverySection } from '@/lib/types';

interface BookSectionProps {
  section: DiscoverySection;
}

export function BookSection({ section }: BookSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-display text-2xl text-ink">{section.title}</h2>
        {section.status === 'unavailable' ? (
          <p className="text-sm text-amber-800">Temporarily unavailable</p>
        ) : null}
      </div>
      {section.status === 'unavailable' ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This shelf could not be loaded from Google Books right now. Other
          sections may still work.
        </p>
      ) : section.books.length === 0 ? (
        <p className="text-sm text-ink/55">No books in this section yet.</p>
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
