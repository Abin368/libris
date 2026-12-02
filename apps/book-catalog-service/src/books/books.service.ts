import {
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { BookProvider, Prisma } from '../generated/prisma/client.js';
import { isGoogleBooksError } from '../google-books/google-books.errors.js';
import { GoogleBooksService } from '../google-books/google-books.service.js';
import type { NormalizedGoogleBook } from '../google-books/google-books.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { mapWithConcurrency } from './books.concurrency.js';
import {
  DISCOVERY_FETCH_CONCURRENCY,
  DISCOVERY_SECTION_LIMIT,
  resolveDiscoverySections,
  type DiscoverySectionDefinition,
} from './books.discovery.js';
import { rethrowAsGoogleBooksHttpException } from './books.errors.js';
import type { DiscoveryBooksQuery } from './dto/discovery-books.dto.js';
import {
  type BookDiscoveryResponse,
  type BookImportResponse,
  type BookSearchResponse,
  type DiscoverySectionResponse,
  type ProviderBookResponse,
  type StoredBookResponse,
  toProviderBookResponse,
  toStoredBookResponse,
} from './dto/book-response.dto.js';
import type { SearchBooksQuery } from './dto/search-books.dto.js';

const BOOK_SELECT = {
  id: true,
  provider: true,
  providerVolumeId: true,
  isbn10: true,
  isbn13: true,
  title: true,
  authors: true,
  description: true,
  publisher: true,
  publishedDate: true,
  pageCount: true,
  categories: true,
  language: true,
  coverImageUrl: true,
  createdAt: true,
  updatedAt: true,
} as const;

type StoredBookRow = Prisma.BookGetPayload<{ select: typeof BOOK_SELECT }>;

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

@Injectable()
export class BooksService {
  private readonly logger = new Logger(BooksService.name);

  constructor(
    @Inject(GoogleBooksService)
    private readonly googleBooks: GoogleBooksService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /**
   * Searches Google Books and returns normalized results. Never persists.
   */
  async search(query: SearchBooksQuery): Promise<BookSearchResponse> {
    try {
      const result = await this.googleBooks.search({
        query: query.q,
        maxResults: query.maxResults,
        startIndex: query.startIndex,
        language: query.language,
      });
      return {
        totalItems: result.totalItems,
        books: result.books.map(toProviderBookResponse),
      };
    } catch (error) {
      rethrowAsGoogleBooksHttpException(error);
    }
  }

  /**
   * Returns curated discovery sections. Never persists. Individual section
   * failures become `status: 'unavailable'` without failing the whole response.
   */
  async discovery(
    query: DiscoveryBooksQuery,
  ): Promise<BookDiscoveryResponse> {
    const sections = resolveDiscoverySections(query.genres);
    const resolved = await mapWithConcurrency(
      sections,
      DISCOVERY_FETCH_CONCURRENCY,
      (section) => this.loadDiscoverySection(section),
    );
    return { sections: resolved };
  }

  /**
   * Loads a book already stored in Libris by its local UUID. Does not call
   * Google Books.
   */
  async getById(id: string): Promise<StoredBookResponse> {
    const book = await this.prisma.book.findUnique({
      where: { id },
      select: BOOK_SELECT,
    });
    if (!book) {
      throw new NotFoundException('Book not found');
    }
    return toStoredBookResponse(book);
  }

  /**
   * Fetches a Google Books volume without saving it.
   */
  async getGoogleBooksVolume(
    volumeId: string,
  ): Promise<ProviderBookResponse> {
    try {
      const book = await this.googleBooks.getVolume(volumeId);
      return toProviderBookResponse(book);
    } catch (error) {
      rethrowAsGoogleBooksHttpException(error);
    }
  }

  /**
   * Explicitly imports a Google Books volume into Libris. Idempotent: repeated
   * calls for the same provider volume or matching ISBN return the existing
   * row without overwriting it.
   */
  async importGoogleBooksVolume(
    volumeId: string,
  ): Promise<BookImportResponse> {
    let normalized: NormalizedGoogleBook;
    try {
      normalized = await this.googleBooks.getVolume(volumeId);
    } catch (error) {
      rethrowAsGoogleBooksHttpException(error);
    }

    const existing = await this.findExistingForImport(normalized);
    if (existing) {
      return { created: false, book: toStoredBookResponse(existing) };
    }

    try {
      const created = await this.prisma.book.create({
        data: {
          provider: BookProvider.GOOGLE_BOOKS,
          providerVolumeId: normalized.providerVolumeId,
          isbn10: normalized.isbn10,
          isbn13: normalized.isbn13,
          title: normalized.title,
          authors: normalized.authors,
          description: normalized.description,
          publisher: normalized.publisher,
          publishedDate: normalized.publishedDate,
          pageCount: normalized.pageCount,
          categories: normalized.categories,
          language: normalized.language,
          coverImageUrl: normalized.coverImageUrl,
        },
        select: BOOK_SELECT,
      });
      return { created: true, book: toStoredBookResponse(created) };
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        const recovered = await this.findExistingForImport(normalized);
        if (recovered) {
          return { created: false, book: toStoredBookResponse(recovered) };
        }
      }
      this.failImport(error);
    }
  }

  private async loadDiscoverySection(
    section: DiscoverySectionDefinition,
  ): Promise<DiscoverySectionResponse> {
    try {
      const result = await this.googleBooks.search({
        query: section.query,
        maxResults: DISCOVERY_SECTION_LIMIT,
        startIndex: 0,
      });
      return {
        id: section.id,
        title: section.title,
        status: 'ok',
        books: result.books.map(toProviderBookResponse),
      };
    } catch (error) {
      const reason = isGoogleBooksError(error)
        ? error.code
        : error instanceof Error
          ? error.name
          : 'unknown';
      this.logger.warn(
        `Discovery section "${section.id}" unavailable (${reason})`,
      );
      return {
        id: section.id,
        title: section.title,
        status: 'unavailable',
        books: [],
      };
    }
  }

  /**
   * Deduplication order: exact provider volume, then ISBN-13, then ISBN-10.
   * Existing rows are never updated when a different volume shares an ISBN.
   */
  private async findExistingForImport(
    book: NormalizedGoogleBook,
  ): Promise<StoredBookRow | null> {
    const byProvider = await this.prisma.book.findUnique({
      where: {
        provider_providerVolumeId: {
          provider: BookProvider.GOOGLE_BOOKS,
          providerVolumeId: book.providerVolumeId,
        },
      },
      select: BOOK_SELECT,
    });
    if (byProvider) {
      return byProvider;
    }

    if (book.isbn13) {
      const byIsbn13 = await this.prisma.book.findFirst({
        where: { isbn13: book.isbn13 },
        select: BOOK_SELECT,
      });
      if (byIsbn13) {
        return byIsbn13;
      }
    }

    if (book.isbn10) {
      const byIsbn10 = await this.prisma.book.findFirst({
        where: { isbn10: book.isbn10 },
        select: BOOK_SELECT,
      });
      if (byIsbn10) {
        return byIsbn10;
      }
    }

    return null;
  }

  private failImport(error: unknown): never {
    this.logger.error(
      `Book import failed${
        error instanceof Error ? ` (${error.name})` : ''
      }`,
    );
    throw new InternalServerErrorException('Book import failed');
  }
}
