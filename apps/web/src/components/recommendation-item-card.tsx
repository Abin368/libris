'use client';

import Image from 'next/image';
import Link from 'next/link';

import { BookCard } from '@/components/book-card';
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
      />
    );
  }

  if (!href) {
    return (
      <article className="flex w-[9.5rem] shrink-0 flex-col gap-2 sm:w-40">
        <div className="relative aspect-[2/3] rounded-md bg-ink/10" />
        <h3 className="line-clamp-2 text-sm font-semibold text-ink">
          {item.title}
        </h3>
        <p className="line-clamp-1 text-xs text-ink/60">{authors}</p>
        {item.explanation ? (
          <p className="text-[11px] leading-snug text-ink/55">
            {item.explanation}
          </p>
        ) : null}
      </article>
    );
  }

  return (
    <article className="group flex w-[9.5rem] shrink-0 flex-col gap-2 sm:w-40">
      <Link
        href={href}
        className="relative block aspect-[2/3] overflow-hidden rounded-md bg-ink/10 shadow-sm transition group-hover:shadow-md"
      >
        {item.coverImageUrl ? (
          <Image
            src={item.coverImageUrl}
            alt={`Cover of ${item.title}`}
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
      <CatalogBookMeta title={item.title} authors={authors} href={href} />
      {item.explanation ? (
        <p className="text-[11px] leading-snug text-ink/55">{item.explanation}</p>
      ) : null}
    </article>
  );
}

function CatalogBookMeta({
  title,
  authors,
  href,
}: {
  title: string;
  authors: string;
  href: string;
}) {
  return (
    <div className="space-y-1">
      <Link href={href} className="block">
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
          {title}
        </h3>
        <p className="line-clamp-1 text-xs text-ink/60">{authors}</p>
      </Link>
    </div>
  );
}