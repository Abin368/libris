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
}

export interface GoogleBooksSearchParams {
  query: string;
  maxResults?: number;
  startIndex?: number;
  language?: string;
}

export interface GoogleBooksSearchResult {
  totalItems: number;
  books: NormalizedGoogleBook[];
}
