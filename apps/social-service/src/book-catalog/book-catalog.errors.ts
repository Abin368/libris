export type BookCatalogErrorCode =
  | 'NOT_FOUND'
  | 'TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'INVALID_RESPONSE';

export class BookCatalogError extends Error {
  readonly code: BookCatalogErrorCode;

  constructor(code: BookCatalogErrorCode) {
    super(code);
    this.code = code;
  }
}