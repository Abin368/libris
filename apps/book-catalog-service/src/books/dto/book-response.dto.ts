import type { BookProvider } from '../../generated/prisma/client.js';
import type { NormalizedGoogleBook } from '../../google-books/google-books.types.js';
import { effectiveCoverImageUrl } from '../cover-image-url.js';

/** Provider volume as returned by search / discovery / provider lookup. */
export interface ProviderBookResponse {
  providerVolumeId: string;
  title: string;
  authors: string[];
  description: string | null;
  publisher: string | null;
  publishedDate: string | null;
  pageCount: number | null;
  categories: string[];
  language: string | null;
  /** Effective cover after catalog override (when known). */
  coverImageUrl: string | null;
  isbn10: string | null;
  isbn13: string | null;
  /** Google Books community average when the provider supplies one. */
  averageRating: number | null;
  /** Google Books ratings count when the provider supplies one. */
  ratingsCount: number | null;
}

/** A book row stored in Libris. */
export interface StoredBookResponse {
  id: string;
  provider: BookProvider;
  providerVolumeId: string;
  isbn10: string | null;
  isbn13: string | null;
  title: string;
  authors: string[];
  description: string | null;
  publisher: string | null;
  publishedDate: string | null;
  pageCount: number | null;
  categories: string[];
  language: string | null;
  /** Effective cover: override when set, otherwise provider. */
  coverImageUrl: string | null;
  /** Raw provider cover column. */
  providerCoverImageUrl: string | null;
  /** Admin override URL, if any. */
  coverOverrideUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface BookSearchResponse {
  totalItems: number;
  books: ProviderBookResponse[];
}

export interface DiscoverySectionResponse {
  id: string;
  title: string;
  /** `ok` when Google Books answered; `unavailable` when this section failed alone. */
  status: 'ok' | 'unavailable';
  books: ProviderBookResponse[];
}

export interface BookDiscoveryResponse {
  sections: DiscoverySectionResponse[];
}

export interface BookImportResponse {
  /** True when this request inserted the row; false when an existing row was reused. */
  created: boolean;
  book: StoredBookResponse;
}

export function toProviderBookResponse(
  book: NormalizedGoogleBook,
): ProviderBookResponse {
  return {
    providerVolumeId: book.providerVolumeId,
    title: book.title,
    authors: book.authors,
    description: book.description,
    publisher: book.publisher,
    publishedDate: book.publishedDate,
    pageCount: book.pageCount,
    categories: book.categories,
    language: book.language,
    coverImageUrl: book.coverImageUrl,
    isbn10: book.isbn10,
    isbn13: book.isbn13,
    averageRating: book.averageRating ?? null,
    ratingsCount: book.ratingsCount ?? null,
  };
}

export function toStoredBookResponse(book: {
  id: string;
  provider: BookProvider;
  providerVolumeId: string;
  isbn10: string | null;
  isbn13: string | null;
  title: string;
  authors: string[];
  description: string | null;
  publisher: string | null;
  publishedDate: string | null;
  pageCount: number | null;
  categories: string[];
  language: string | null;
  coverImageUrl: string | null;
  coverOverrideUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}): StoredBookResponse {
  return {
    id: book.id,
    provider: book.provider,
    providerVolumeId: book.providerVolumeId,
    isbn10: book.isbn10,
    isbn13: book.isbn13,
    title: book.title,
    authors: book.authors,
    description: book.description,
    publisher: book.publisher,
    publishedDate: book.publishedDate,
    pageCount: book.pageCount,
    categories: book.categories,
    language: book.language,
    coverImageUrl: effectiveCoverImageUrl(
      book.coverImageUrl,
      book.coverOverrideUrl,
    ),
    providerCoverImageUrl: book.coverImageUrl,
    coverOverrideUrl: book.coverOverrideUrl,
    createdAt: book.createdAt,
    updatedAt: book.updatedAt,
  };
}
