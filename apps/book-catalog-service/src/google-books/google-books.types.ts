/**
 * Subset of Google Books volume JSON used by the catalog client. Fields are
 * optional because the provider omits them freely; the mapper treats absence
 * as null / empty rather than failing the whole response.
 */
export interface GoogleBooksIndustryIdentifier {
  type?: string;
  identifier?: string;
}

export interface GoogleBooksImageLinks {
  smallThumbnail?: string;
  thumbnail?: string;
  small?: string;
  medium?: string;
  large?: string;
  extraLarge?: string;
}

export interface GoogleBooksVolumeInfo {
  title?: string;
  authors?: string[];
  description?: string;
  publisher?: string;
  publishedDate?: string;
  pageCount?: number;
  categories?: string[];
  language?: string;
  /** Google Books community average (typically 1–5). Not a global rank. */
  averageRating?: number;
  /** Number of Google Books ratings contributing to averageRating. */
  ratingsCount?: number;
  imageLinks?: GoogleBooksImageLinks;
  industryIdentifiers?: GoogleBooksIndustryIdentifier[];
}

export interface GoogleBooksVolume {
  id?: string;
  volumeInfo?: GoogleBooksVolumeInfo;
}

export interface GoogleBooksVolumesListResponse {
  kind?: string;
  totalItems?: number;
  items?: GoogleBooksVolume[];
}

/**
 * Provider-agnostic catalog shape produced by the Google Books mapper. Aligned
 * with the Book Prisma model fields that come from an external provider
 * (no Libris id / timestamps). Search and getVolume never persist this.
 */
export interface NormalizedGoogleBook {
  providerVolumeId: string;
  title: string;
  authors: string[];
  description: string | null;
  publisher: string | null;
  publishedDate: string | null;
  pageCount: number | null;
  categories: string[];
  language: string | null;
  coverImageUrl: string | null;
  isbn10: string | null;
  isbn13: string | null;
  /** Provider community average rating when present; never fabricated. */
  averageRating: number | null;
  /** Provider ratings count when present; never fabricated. */
  ratingsCount: number | null;
}

export type GoogleBooksOrderBy = 'relevance' | 'newest';
export type GoogleBooksPrintType = 'all' | 'books' | 'magazines';

export interface GoogleBooksSearchParams {
  query: string;
  maxResults?: number;
  startIndex?: number;
  language?: string;
  /** Google volumes.list orderBy. Default is provider relevance. */
  orderBy?: GoogleBooksOrderBy;
  /** Restrict to books / magazines when set. */
  printType?: GoogleBooksPrintType;
}

export interface GoogleBooksSearchResult {
  totalItems: number;
  books: NormalizedGoogleBook[];
}
