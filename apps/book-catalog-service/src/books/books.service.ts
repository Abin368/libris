import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import {
  BookProvider,
  CoverIssueStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { isGoogleBooksError } from '../google-books/google-books.errors.js';
import { GoogleBooksService } from '../google-books/google-books.service.js';
import type { NormalizedGoogleBook } from '../google-books/google-books.types.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { mapWithConcurrency } from './books.concurrency.js';
import {
  DISCOVERY_FETCH_CONCURRENCY,
  DISCOVERY_SECTION_LIMIT,
  resolveDiscoverySections,
  type DiscoveryRanking,
  type DiscoverySectionDefinition,
} from './books.discovery.js';
import {
  excludeBooksSeenEarlier,
  rememberBooks,
  rememberVolumeIds,
  selectDiscoveryBooks,
} from './books.discovery-quality.js';
import { rethrowAsGoogleBooksHttpException } from './books.errors.js';
import {
  assertCoverImageUrl,
  effectiveCoverImageUrl,
  withCoverOverrideCacheBust,
} from './cover-image-url.js';
import {
  parseExcludeVolumeIds,
  type DiscoveryBooksQuery,
} from './dto/discovery-books.dto.js';
import {
  type BookDiscoveryResponse,
  type BookImportResponse,
  type BookSearchResponse,
  type DiscoverySectionResponse,
  type ProviderBookResponse,
  toProviderBookResponse,
  toStoredBookResponse,
  type StoredBookResponse,
} from './dto/book-response.dto.js';
import {
  type CoverIssueReportResponse,
  type CoverOverrideResponse,
  type CoverReportsListResponse,
  toCoverIssueReportResponse,
  toCoverOverrideResponse,
} from './dto/cover-report-response.dto.js';
import type {
  CreateCoverReportDto,
  ListAdminCoverReportsQuery,
  ReviewCoverReportDto,
  SetCoverOverrideDto,
} from './dto/cover-report.dto.js';
import type { SearchBooksQuery } from './dto/search-books.dto.js';
import { TtlCache } from './discovery-cache.js';
import { DiscoveryCacheSettings } from './discovery-cache.settings.js';
import { toBookCoverUpdatedOutboxEvent } from './events/book-cover-updated.event.js';
import { toCoverIssueReportedOutboxEvent } from './events/cover-issue-reported.event.js';

type DiscoverySectionLoadResult = {
  id: string;
  title: string;
  status: 'ok' | 'unavailable';
  ranking: DiscoveryRanking;
  candidates: ProviderBookResponse[];
};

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
  coverOverrideUrl: true,
  createdAt: true,
  updatedAt: true,
} as const;

const COVER_REPORT_SELECT = {
  id: true,
  bookId: true,
  reporterUserId: true,
  issueType: true,
  status: true,
  description: true,
  suggestedImageUrl: true,
  reviewedAt: true,
  reviewedByUserId: true,
  reviewNote: true,
  createdAt: true,
  updatedAt: true,
} as const;

const COVER_REPORT_BOOK_SELECT = {
  id: true,
  title: true,
  authors: true,
  isbn10: true,
  isbn13: true,
  providerVolumeId: true,
  coverImageUrl: true,
  coverOverrideUrl: true,
  categories: true,
} as const;

type StoredBookRow = Prisma.BookGetPayload<{ select: typeof BOOK_SELECT }>;

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

@Injectable()
export class BooksService {
  private readonly logger = new Logger(BooksService.name);
  /**
   * Caches provider candidate pages (pre-rotation) so session/rotation changes
   * can reshuffle shelves without another Google Books fan-out.
   */
  private readonly discoveryCache: TtlCache<DiscoverySectionLoadResult[]>;

  constructor(
    @Inject(GoogleBooksService)
    private readonly googleBooks: GoogleBooksService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OutboxWriterService)
    private readonly outbox: OutboxWriterService,
    @Inject(DiscoveryCacheSettings)
    discoveryCacheSettings: DiscoveryCacheSettings,
  ) {
    this.discoveryCache = new TtlCache(discoveryCacheSettings.ttlMs);
  }

  invalidateDiscoveryCache(): void {
    this.discoveryCache.clear();
  }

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
        orderBy: query.orderBy,
        printType: 'books',
      });
      const books = await this.applyCatalogCoverOverrides(
        result.books.map(toProviderBookResponse),
      );
      return {
        totalItems: result.totalItems,
        books,
      };
    } catch (error) {
      rethrowAsGoogleBooksHttpException(error);
    }
  }

  /**
   * Returns curated discovery sections. Never persists. Individual section
   * failures become `status: 'unavailable'` without failing the whole response.
   * Provider candidate pages are cached in-process; sessionSeed/rotation only
   * reshuffle the assembled shelves so homepage refreshes stay cheap.
   */
  async discovery(
    query: DiscoveryBooksQuery,
  ): Promise<BookDiscoveryResponse> {
    const sections = resolveDiscoverySections(query.genres);
    const cacheKey =
      sections.length === 0
        ? 'empty'
        : sections.map((section) => section.id).join(',');
    let loaded = this.discoveryCache.get(cacheKey);
    if (!loaded) {
      loaded = await mapWithConcurrency(
        sections,
        DISCOVERY_FETCH_CONCURRENCY,
        (section) => this.loadDiscoverySection(section),
      );
      // Only cache when at least one shelf has candidates — avoid locking in
      // empty ok sections after a sparse Google response.
      if (
        loaded.some(
          (section) => section.status === 'ok' && section.candidates.length > 0,
        )
      ) {
        this.discoveryCache.set(cacheKey, loaded);
      }
    }

    return {
      // Exclude earlier-shelf / recently-shown books before truncating so
      // overlapping newest queries still fill later shelves.
      sections: this.assembleDiscoverySections(loaded, {
        sessionSeed: query.sessionSeed,
        rotation: query.rotation,
        excludeVolumeIds: parseExcludeVolumeIds(query.excludeVolumeIds),
      }),
    };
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
      const [withOverride] = await this.applyCatalogCoverOverrides([
        toProviderBookResponse(book),
      ]);
      return withOverride;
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

  async createCoverReport(
    reporterUserId: string,
    dto: CreateCoverReportDto,
  ): Promise<CoverIssueReportResponse> {
    const bookId = await this.resolveBookIdForReport(dto);
    const suggestedImageUrl =
      dto.suggestedImageUrl === undefined
        ? undefined
        : assertCoverImageUrl(dto.suggestedImageUrl);

    const existingPending = await this.prisma.coverIssueReport.findFirst({
      where: {
        bookId,
        reporterUserId,
        status: CoverIssueStatus.PENDING,
      },
      select: { id: true },
    });
    if (existingPending) {
      throw new ConflictException(
        'An active cover report already exists for this book',
      );
    }

    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { title: true },
    });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const report = await tx.coverIssueReport.create({
          data: {
            bookId,
            reporterUserId,
            issueType: dto.issueType,
            description: dto.description ?? null,
            suggestedImageUrl: suggestedImageUrl ?? null,
          },
          select: COVER_REPORT_SELECT,
        });
        await this.outbox.enqueue(
          tx,
          toCoverIssueReportedOutboxEvent({
            userId: reporterUserId,
            bookId,
            reportId: report.id,
            issueType: dto.issueType,
            bookTitle: book?.title ?? null,
          }),
        );
        return report;
      });
      return toCoverIssueReportResponse(created);
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException(
          'An active cover report already exists for this book',
        );
      }
      this.logger.error(
        `Cover report creation failed${
          error instanceof Error ? ` (${error.name})` : ''
        }`,
      );
      throw new InternalServerErrorException('Cover report creation failed');
    }
  }

  async listMyCoverReports(
    reporterUserId: string,
  ): Promise<CoverIssueReportResponse[]> {
    const reports = await this.prisma.coverIssueReport.findMany({
      where: { reporterUserId },
      orderBy: { createdAt: 'desc' },
      select: {
        ...COVER_REPORT_SELECT,
        book: { select: COVER_REPORT_BOOK_SELECT },
      },
    });
    return reports.map(toCoverIssueReportResponse);
  }

  async listAdminCoverReports(
    query: ListAdminCoverReportsQuery,
  ): Promise<CoverReportsListResponse> {
    const where: Prisma.CoverIssueReportWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.issueType ? { issueType: query.issueType } : {}),
      ...(query.q
        ? {
            book: {
              OR: [
                { title: { contains: query.q, mode: 'insensitive' } },
                { isbn10: { contains: query.q, mode: 'insensitive' } },
                { isbn13: { contains: query.q, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };

    const [total, reports] = await Promise.all([
      this.prisma.coverIssueReport.count({ where }),
      this.prisma.coverIssueReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: query.offset,
        take: query.limit,
        select: {
          ...COVER_REPORT_SELECT,
          book: { select: COVER_REPORT_BOOK_SELECT },
        },
      }),
    ]);

    return {
      items: reports.map(toCoverIssueReportResponse),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async reviewCoverReport(
    reportId: string,
    reviewerUserId: string,
    dto: ReviewCoverReportDto,
  ): Promise<CoverIssueReportResponse> {
    const report = await this.prisma.coverIssueReport.findUnique({
      where: { id: reportId },
      select: { ...COVER_REPORT_SELECT, bookId: true },
    });
    if (!report) {
      throw new NotFoundException('Cover report not found');
    }
    if (report.status !== CoverIssueStatus.PENDING) {
      throw new ConflictException('Cover report has already been reviewed');
    }

    const reviewedAt = new Date();
    const nextStatus =
      dto.decision === 'APPROVE'
        ? CoverIssueStatus.APPROVED
        : CoverIssueStatus.REJECTED;

    const overrideInput =
      dto.decision === 'APPROVE' ? dto.coverOverrideUrl : undefined;
    const coverOverrideUrl =
      overrideInput === undefined
        ? undefined
        : overrideInput === null
          ? null
          : withCoverOverrideCacheBust(assertCoverImageUrl(overrideInput));

    const updated = await this.prisma.$transaction(async (tx) => {
      if (coverOverrideUrl !== undefined) {
        const book = await tx.book.update({
          where: { id: report.bookId },
          data: { coverOverrideUrl },
          select: BOOK_SELECT,
        });
        await this.outbox.enqueue(
          tx,
          toBookCoverUpdatedOutboxEvent({
            bookId: book.id,
            providerVolumeId: book.providerVolumeId,
            coverImageUrl: effectiveCoverImageUrl(
              book.coverImageUrl,
              book.coverOverrideUrl,
            ),
            coverOverrideUrl: book.coverOverrideUrl,
          }),
        );
      }

      return tx.coverIssueReport.update({
        where: { id: reportId },
        data: {
          status: nextStatus,
          reviewedAt,
          reviewedByUserId: reviewerUserId,
          reviewNote: dto.reviewNote ?? null,
        },
        select: {
          ...COVER_REPORT_SELECT,
          book: { select: COVER_REPORT_BOOK_SELECT },
        },
      });
    });

    if (coverOverrideUrl !== undefined) {
      this.invalidateDiscoveryCache();
    }
    return toCoverIssueReportResponse(updated);
  }

  async setCoverOverride(
    bookId: string,
    dto: SetCoverOverrideDto,
  ): Promise<CoverOverrideResponse> {
    const existing = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Book not found');
    }

    const coverOverrideUrl =
      dto.coverOverrideUrl === null
        ? null
        : withCoverOverrideCacheBust(assertCoverImageUrl(dto.coverOverrideUrl));

    const updated = await this.prisma.$transaction(async (tx) => {
      const book = await tx.book.update({
        where: { id: bookId },
        data: { coverOverrideUrl },
        select: BOOK_SELECT,
      });
      await this.outbox.enqueue(
        tx,
        toBookCoverUpdatedOutboxEvent({
          bookId: book.id,
          providerVolumeId: book.providerVolumeId,
          coverImageUrl: effectiveCoverImageUrl(
            book.coverImageUrl,
            book.coverOverrideUrl,
          ),
          coverOverrideUrl: book.coverOverrideUrl,
        }),
      );
      return book;
    });
    this.invalidateDiscoveryCache();
    return toCoverOverrideResponse(updated);
  }

  private async resolveBookIdForReport(
    dto: CreateCoverReportDto,
  ): Promise<string> {
    if (dto.bookId !== undefined) {
      const book = await this.prisma.book.findUnique({
        where: { id: dto.bookId },
        select: { id: true },
      });
      if (!book) {
        throw new NotFoundException('Book not found');
      }
      return book.id;
    }

    const imported = await this.importGoogleBooksVolume(dto.providerVolumeId!);
    return imported.book.id;
  }

  /**
   * When a provider volume is already in the catalog with an override, replace
   * the public coverImageUrl with that override.
   */
  private async applyCatalogCoverOverrides(
    books: ProviderBookResponse[],
  ): Promise<ProviderBookResponse[]> {
    if (books.length === 0) {
      return books;
    }

    const volumeIds = [...new Set(books.map((book) => book.providerVolumeId))];
    const rows = await this.prisma.book.findMany({
      where: {
        provider: BookProvider.GOOGLE_BOOKS,
        providerVolumeId: { in: volumeIds },
        coverOverrideUrl: { not: null },
      },
      select: { providerVolumeId: true, coverOverrideUrl: true },
    });
    if (rows.length === 0) {
      return books;
    }

    const overrides = new Map(
      rows.map((row) => [row.providerVolumeId, row.coverOverrideUrl!]),
    );
    return books.map((book) => {
      const override = overrides.get(book.providerVolumeId);
      if (override === undefined) {
        return book;
      }
      return { ...book, coverImageUrl: override };
    });
  }

  private async loadDiscoverySection(
    section: DiscoverySectionDefinition,
  ): Promise<DiscoverySectionLoadResult> {
    try {
      const fetchLimit = Math.min(
        40,
        Math.max(
          DISCOVERY_SECTION_LIMIT,
          section.fetchLimit ?? DISCOVERY_SECTION_LIMIT,
        ),
      );
      const result = await this.googleBooks.search({
        query: section.query,
        maxResults: fetchLimit,
        startIndex: 0,
        orderBy: section.orderBy,
        printType: 'books',
        // Prefer English metadata for homepage shelves; search still accepts
        // any language via the public search endpoint.
        language: 'en',
      });
      const overridden = await this.applyCatalogCoverOverrides(
        result.books.map(toProviderBookResponse),
      );
      return {
        id: section.id,
        title: section.title,
        status: 'ok',
        ranking: section.ranking ?? 'provider',
        candidates: overridden,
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
        ranking: section.ranking ?? 'provider',
        candidates: [],
      };
    }
  }

  /**
   * Prefer unique covers across shelves: Latest Releases wins, then Popular
   * Books, then genre shelves. Drop already-seen / recently-shown candidates
   * before ranking so later shelves can fill from the rest of the provider page.
   * Session seed + rotation pick a deterministic window into the ranked pool.
   */
  private assembleDiscoverySections(
    sections: DiscoverySectionLoadResult[],
    options: {
      sessionSeed?: string;
      rotation?: number;
      excludeVolumeIds?: string[];
    } = {},
  ): DiscoverySectionResponse[] {
    const crossShelfSeen = new Set<string>();
    const recentlyShown = new Set<string>();
    rememberVolumeIds(recentlyShown, options.excludeVolumeIds ?? []);
    return sections.map((section) => {
      if (section.status !== 'ok') {
        return {
          id: section.id,
          title: section.title,
          status: 'unavailable',
          books: [],
        };
      }
      // Always honour earlier-shelf dedupe. Recently-shown exclusions are
      // best-effort — if they would leave the shelf empty, fall back.
      const withoutEarlier = excludeBooksSeenEarlier(
        section.candidates,
        crossShelfSeen,
      );
      const withoutRecent = excludeBooksSeenEarlier(
        withoutEarlier,
        recentlyShown,
      );
      const preferred = selectDiscoveryBooks(withoutRecent, {
        limit: DISCOVERY_SECTION_LIMIT,
        ranking: section.ranking,
        sessionSeed: options.sessionSeed,
        rotation: options.rotation,
        sectionId: section.id,
      });
      const books =
        preferred.length > 0
          ? preferred
          : selectDiscoveryBooks(withoutEarlier, {
              limit: DISCOVERY_SECTION_LIMIT,
              ranking: section.ranking,
              sessionSeed: options.sessionSeed,
              rotation: options.rotation,
              sectionId: section.id,
            });
      rememberBooks(crossShelfSeen, books);
      return {
        id: section.id,
        title: section.title,
        status: 'ok',
        books,
      };
    });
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
