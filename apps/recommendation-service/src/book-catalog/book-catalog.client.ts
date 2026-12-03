import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  BOOK_CATALOG_FETCH,
  type BookCatalogFetch,
} from './book-catalog.fetch.js';
import { BookCatalogSettings } from './book-catalog.settings.js';

export interface StoredBookDetails {
  id: string;
  providerVolumeId: string;
  title: string;
  authors: string[];
  categories: string[];
  language: string | null;
  coverImageUrl: string | null;
}

export interface ProviderBookDetails {
  providerVolumeId: string;
  title: string;
  authors: string[];
  categories: string[];
  language: string | null;
  coverImageUrl: string | null;
}

export interface DiscoverySection {
  id: string;
  title: string;
  status: 'ok' | 'unavailable';
  books: ProviderBookDetails[];
}

export interface DiscoveryResponse {
  sections: DiscoverySection[];
}

const BATCH_CHUNK_SIZE = 8;

@Injectable()
export class BookCatalogClient {
  private readonly logger = new Logger(BookCatalogClient.name);

  constructor(
    @Inject(BookCatalogSettings) private readonly settings: BookCatalogSettings,
    @Inject(BOOK_CATALOG_FETCH) private readonly fetchFn: BookCatalogFetch,
  ) {}

  async discovery(
    authorization: string,
    genres?: string,
  ): Promise<DiscoveryResponse | null> {
    const params = genres ? `?genres=${encodeURIComponent(genres)}` : '';
    const url = `${this.settings.baseUrl}/books/discovery${params}`;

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
      this.logger.warn(
        `GET /books/discovery ${isTimeout ? 'timed out' : 'failed'}`,
      );
      return null;
    }

    if (!response.ok) {
      this.logger.warn(`GET /books/discovery returned ${response.status}`);
      return null;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return null;
    }

    return this.parseDiscovery(payload);
  }

  async getStoredBook(
    bookId: string,
    authorization: string,
  ): Promise<StoredBookDetails | null> {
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
      this.logger.warn(
        `GET /books/:id ${isTimeout ? 'timed out' : 'failed'} (${bookId})`,
      );
      return null;
    }

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      this.logger.warn(`GET /books/:id returned ${response.status}`);
      return null;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return null;
    }

    return this.parseStored(payload, bookId);
  }

  async getBooksByIds(
    bookIds: readonly string[],
    authorization: string,
  ): Promise<Map<string, StoredBookDetails | null>> {
    const unique = [...new Set(bookIds)];
    const result = new Map<string, StoredBookDetails | null>();

    for (let i = 0; i < unique.length; i += BATCH_CHUNK_SIZE) {
      const chunk = unique.slice(i, i + BATCH_CHUNK_SIZE);
      const settled = await Promise.all(
        chunk.map(async (id) => ({
          id,
          book: await this.getStoredBook(id, authorization),
        })),
      );
      for (const { id, book } of settled) {
        result.set(id, book);
      }
    }

    return result;
  }

  private parseStored(
    payload: unknown,
    expectedId: string,
  ): StoredBookDetails | null {
    if (typeof payload !== 'object' || payload === null) {
      return null;
    }
    const record = payload as Record<string, unknown>;
    if (typeof record.id !== 'string' || record.id !== expectedId) {
      return null;
    }
    if (typeof record.providerVolumeId !== 'string') {
      return null;
    }
    if (typeof record.title !== 'string') {
      return null;
    }

    return {
      id: record.id,
      providerVolumeId: record.providerVolumeId,
      title: record.title,
      authors: this.parseStringArray(record.authors),
      categories: this.parseStringArray(record.categories),
      language:
        typeof record.language === 'string' ? record.language : null,
      coverImageUrl:
        typeof record.coverImageUrl === 'string' ? record.coverImageUrl : null,
    };
  }

  private parseDiscovery(payload: unknown): DiscoveryResponse | null {
    if (typeof payload !== 'object' || payload === null) {
      return null;
    }
    const sectionsRaw = (payload as { sections?: unknown }).sections;
    if (!Array.isArray(sectionsRaw)) {
      return null;
    }

    const sections: DiscoverySection[] = [];
    for (const section of sectionsRaw) {
      if (typeof section !== 'object' || section === null) {
        continue;
      }
      const record = section as Record<string, unknown>;
      if (typeof record.id !== 'string' || typeof record.title !== 'string') {
        continue;
      }
      const status = record.status === 'unavailable' ? 'unavailable' : 'ok';
      const booksRaw = record.books;
      const books: ProviderBookDetails[] = [];
      if (Array.isArray(booksRaw)) {
        for (const book of booksRaw) {
          const parsed = this.parseProviderBook(book);
          if (parsed) {
            books.push(parsed);
          }
        }
      }
      sections.push({ id: record.id, title: record.title, status, books });
    }

    return { sections };
  }

  private parseProviderBook(payload: unknown): ProviderBookDetails | null {
    if (typeof payload !== 'object' || payload === null) {
      return null;
    }
    const record = payload as Record<string, unknown>;
    if (typeof record.providerVolumeId !== 'string') {
      return null;
    }
    if (typeof record.title !== 'string') {
      return null;
    }

    return {
      providerVolumeId: record.providerVolumeId,
      title: record.title,
      authors: this.parseStringArray(record.authors),
      categories: this.parseStringArray(record.categories),
      language:
        typeof record.language === 'string' ? record.language : null,
      coverImageUrl:
        typeof record.coverImageUrl === 'string' ? record.coverImageUrl : null,
    };
  }

  private parseStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) {
      return [];
    }
    const result: string[] = [];
    for (const entry of value) {
      if (typeof entry === 'string') {
        result.push(entry);
      }
    }
    return result;
  }
}