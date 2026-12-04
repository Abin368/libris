'use client';

import Link from 'next/link';

import { BookCard } from '@/components/book-card';
import { BookCover } from '@/components/book-cover';
import {
  recommendationDetailHref,
  recommendationItemToProviderBook,
  type RecommendationItem,
} from '@/lib/recommendations';

export function RecommendationItemCard({ item }: { item: RecommendationItem }) {
  const book = recommendationItemToProviderBook(item);
  const href = recommendationDetailHref(item);
  const authors =
    item.authors.length > 0 ? item.authors.join(', ') : 'Unknown author';

  if (book) {
    return (
      <BookCard
        book={book}
        explanation={item.explanation}
        detailHref={href ?? undefined}
        catalogBookId={item.bookId ?? undefined}
      />
    );
  }

  if (!href) {
    return (
      <article className="flex h-full min-w-0 flex-col">
        <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-elevated ring-1 ring-border">
          <BookCover
            title={item.title}
            authors={item.authors}
            coverImageUrl={item.coverImageUrl}
          />
        </div>
        <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-ink">
          {item.title}
        </h3>
        <p className="line-clamp-1 text-xs text-ink/60">{authors}</p>
        {item.explanation ? (
          <p className="mt-1 text-[11px] leading-snug text-ink/55">
            {item.explanation}
          </p>
        ) : null}
      </article>
    );
  }

  return (
    <article className="group flex h-full min-w-0 flex-col">
      <Link
        href={href}
        className="book-card-cover ring-border group-hover:ring-accent/50"
      >
        <div className="book-card-cover-media">
          <BookCover
            title={item.title}
            authors={item.authors}
            coverImageUrl={item.coverImageUrl}
            sizes="160px"
          />
        </div>
      </Link>
      <div className="mt-2 space-y-1">
        <Link href={href} className="block">
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
            {item.title}
          </h3>
          <p className="line-clamp-1 text-xs text-ink/60">{authors}</p>
        </Link>
        {item.explanation ? (
          <p className="text-[11px] leading-snug text-ink/55">{item.explanation}</p>
        ) : null}
      </div>
    </article>
  );
}
