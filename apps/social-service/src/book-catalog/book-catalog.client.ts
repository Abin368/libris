import { Inject, Injectable, Logger } from '@nestjs/common';

import { BookCatalogError } from './book-catalog.errors.js';
import {
  BOOK_CATALOG_FETCH,
  type BookCatalogFetch,
} from './book-catalog.fetch.js';
import { BookCatalogSettings } from './book-catalog.settings.js';

export interface CatalogBookDisplay {
  id: string;
  title: string;
  authors: string[];
  coverImageUrl: string | null;
}

const BATCH_CHUNK_SIZE = 8;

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
  ): Promise<CatalogBookDisplay> {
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

    return this.parseBookDisplay(payload, bookId);
  }

  /**
   * Fetches many books with bounded concurrency. Missing books map to `null`
   * without failing the whole batch (used by feed enrichment).
   */
  async getBooksByIds(
    bookIds: readonly string[],
    authorization: string,
  ): Promise<Map<string, CatalogBookDisplay | null>> {
    const unique = [...new Set(bookIds)];
    const result = new Map<string, CatalogBookDisplay | null>();

    for (let i = 0; i < unique.length; i += BATCH_CHUNK_SIZE) {
      const chunk = unique.slice(i, i + BATCH_CHUNK_SIZE);
      const settled = await Promise.all(
        chunk.map(async (id) => {
          try {
            return { id, book: await this.getBookById(id, authorization) };
          } catch (error) {
            if (error instanceof BookCatalogError && error.code === 'NOT_FOUND') {
              return { id, book: null };
            }
            throw error;
          }
        }),
      );
      for (const { id, book } of settled) {
        result.set(id, book);
      }
    }

    return result;
  }

  private parseBookDisplay(
    payload: unknown,
    expectedId: string,
  ): CatalogBookDisplay {
    if (typeof payload !== 'object' || payload === null) {
      throw new BookCatalogError('INVALID_RESPONSE');
    }

    const record = payload as Record<string, unknown>;
    if (typeof record.id !== 'string' || record.id !== expectedId) {
      throw new BookCatalogError('INVALID_RESPONSE');
    }
    if (typeof record.title !== 'string') {
      throw new BookCatalogError('INVALID_RESPONSE');
    }

    const authorsRaw = record.authors;
    const authors: string[] = [];
    if (Array.isArray(authorsRaw)) {
      for (const a of authorsRaw) {
        if (typeof a === 'string') {
          authors.push(a);
        }
      }
    }

    const cover =
      record.coverImageUrl === null || record.coverImageUrl === undefined
        ? null
        : typeof record.coverImageUrl === 'string'
          ? record.coverImageUrl
          : null;

    return {
      id: record.id,
      title: record.title,
      authors,
      coverImageUrl: cover,
    };
  }
}