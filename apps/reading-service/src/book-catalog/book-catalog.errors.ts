export type BookCatalogErrorCode =
  | 'NOT_FOUND'
  | 'TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'INVALID_RESPONSE';

/**
 * Typed failure from the Book Catalog HTTP client. Messages are safe for
 * clients; raw upstream bodies are never attached.
 */
export class BookCatalogError extends Error {
  readonly code: BookCatalogErrorCode;

  constructor(code: BookCatalogErrorCode, message?: string) {
    super(message ?? defaultMessage(code));
    this.name = 'BookCatalogError';
    this.code = code;
  }
}

export function isBookCatalogError(error: unknown): error is BookCatalogError {
  return error instanceof BookCatalogError;
}

function defaultMessage(code: BookCatalogErrorCode): string {
  switch (code) {
    case 'NOT_FOUND':
      return 'Book not found in catalog';
    case 'TIMEOUT':
      return 'Book catalog service timed out';
    case 'INVALID_RESPONSE':
      return 'Book catalog returned an invalid response';
    default:
      return 'Book catalog service is unavailable';
  }
}
