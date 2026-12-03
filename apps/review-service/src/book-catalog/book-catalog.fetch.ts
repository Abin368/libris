export const BOOK_CATALOG_FETCH = Symbol('BOOK_CATALOG_FETCH');

/** Injectable `fetch` so unit tests can stub outbound Book Catalog calls. */
export type BookCatalogFetch = typeof fetch;
