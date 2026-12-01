/**
 * Injection token for the HTTP function used by {@link GoogleBooksService}.
 * Defaults to `globalThis.fetch`; unit tests replace it with a mock.
 */
export const GOOGLE_BOOKS_FETCH = Symbol('GOOGLE_BOOKS_FETCH');

export type GoogleBooksFetch = typeof fetch;
