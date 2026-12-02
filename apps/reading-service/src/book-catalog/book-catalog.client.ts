import { Inject, Injectable, Logger } from '@nestjs/common';

import { BookCatalogError } from './book-catalog.errors.js';
import {
  BOOK_CATALOG_FETCH,
  type BookCatalogFetch,
} from './book-catalog.fetch.js';
import { BookCatalogSettings } from './book-catalog.settings.js';

/** Minimal catalog fields the Reading Service needs when validating a book. */
export interface CatalogBookSummary {
  id: string;
  pageCount: number | null;
}

/**
 * Typed HTTP client for Book Catalog. Validates that a book UUID exists before
 * creating a library entry. Forwards the caller's Bearer token; never invents
 * identity headers.
 */
@Injectable()
export class BookCatalogClient {
  private readonly logger = new Logger(BookCatalogClient.name);

  constructor(
    @Inject(BookCatalogSettings) private readonly settings: BookCatalogSettings,
    @Inject(BOOK_CATALOG_FETCH) private readonly fetchFn: BookCatalogFetch,
  ) {}

  async getBookById(
    bookId: string,
    authorization: string,
  ): Promise<CatalogBookSummary> {
    const url = `${this.settings.baseUrl}/books/${encodeURIComponent(bookId)}`;

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          authorization,
          accept: 'application/json',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(this.settings.timeoutMs),
      });
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      this.logger.error(
        `GET /books/:id upstream ${isTimeout ? 'timed out' : 'failed'}`,
      );
      throw new BookCatalogError(
        isTimeout ? 'TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
      );
    }

    if (response.status === 404) {
      throw new BookCatalogError('NOT_FOUND');
    }

    if (!response.ok) {
      this.logger.error(`GET /books/:id upstream returned ${response.status}`);
      throw new BookCatalogError('UPSTREAM_UNAVAILABLE');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new BookCatalogError('INVALID_RESPONSE');
    }

    return this.parseBook(payload, bookId);
  }

  private parseBook(payload: unknown, expectedId: string): CatalogBookSummary {
    if (typeof payload !== 'object' || payload === null) {
      throw new BookCatalogError('INVALID_RESPONSE');
    }

    const record = payload as Record<string, unknown>;
    if (typeof record.id !== 'string' || record.id !== expectedId) {
      throw new BookCatalogError('INVALID_RESPONSE');
    }

    return {
      id: record.id,
      pageCount: normalizePageCount(record.pageCount),
    };
  }
}

/** Accept only finite positive integers; anything else becomes null. */
export function normalizePageCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  const pages = Math.trunc(value);
  return pages > 0 ? pages : null;
}
