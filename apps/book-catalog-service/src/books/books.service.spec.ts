import {
  BadGatewayException,
  ConflictException,
  GatewayTimeoutException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { BookProvider, Prisma } from '../generated/prisma/client.js';
import { GoogleBooksError } from '../google-books/google-books.errors.js';
import type { GoogleBooksService } from '../google-books/google-books.service.js';
import type { NormalizedGoogleBook } from '../google-books/google-books.types.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_DISCOVERY_SECTIONS } from './books.discovery.js';
import { BooksService } from './books.service.js';
import type { DiscoveryCacheSettings } from './discovery-cache.settings.js';

const USER_ID = '0192f5a0-0000-7000-8000-0000000000bb';
const ADMIN_ID = '0192f5a0-0000-7000-8000-0000000000cc';
const REPORT_ID = '0192f5a0-0000-7000-8000-0000000000dd';

const sampleProviderBook = (
  overrides: Partial<NormalizedGoogleBook> = {},
): NormalizedGoogleBook => ({
  providerVolumeId: 'vol-1',
  title: 'Dune',
  authors: ['Frank Herbert'],
  description: 'Sand',
  publisher: 'Chilton',
  publishedDate: '1965',
  pageCount: 412,
  categories: ['Science Fiction'],
  language: 'en',
  coverImageUrl: 'https://books.google.com/cover',
  isbn10: '0441172717',
  isbn13: '9780441172719',
  ...overrides,
});

const sampleStoredBook = (overrides: Record<string, unknown> = {}) => ({
  id: '0192f5a0-0000-7000-8000-000000000001',
  provider: BookProvider.GOOGLE_BOOKS,
  providerVolumeId: 'vol-1',
  isbn10: '0441172717',
  isbn13: '9780441172719',
  title: 'Dune',
  authors: ['Frank Herbert'],
  description: 'Sand',
  publisher: 'Chilton',
  publishedDate: '1965',
  pageCount: 412,
  categories: ['Science Fiction'],
  language: 'en',
  coverImageUrl: 'https://books.google.com/cover',
  coverOverrideUrl: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

const sampleReport = (overrides: Record<string, unknown> = {}) => ({
  id: REPORT_ID,
  bookId: sampleStoredBook().id,
  reporterUserId: USER_ID,
  issueType: 'MISSING',
  status: 'PENDING',
  description: null,
  suggestedImageUrl: null,
  reviewedAt: null,
  reviewedByUserId: null,
  reviewNote: null,
  createdAt: new Date('2026-01-02T00:00:00.000Z'),
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  ...overrides,
});

describe('BooksService', () => {
  let googleBooks: {
    search: ReturnType<typeof vi.fn>;
    getVolume: ReturnType<typeof vi.fn>;
  };
  let prisma: {
    book: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    coverIssueReport: {
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
    };
  };
  let service: BooksService;

  beforeEach(() => {
    googleBooks = {
      search: vi.fn(),
      getVolume: vi.fn(),
    };
    prisma = {
      book: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
        update: vi.fn(),
      },
      coverIssueReport: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn().mockResolvedValue(0),
      },
    };
    service = new BooksService(
      googleBooks as unknown as GoogleBooksService,
      prisma as unknown as PrismaService,
      { ttlMs: 60_000 } as DiscoveryCacheSettings,
    );
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('search', () => {
    it('returns normalized Google Books results without persisting', async () => {
      googleBooks.search.mockResolvedValue({
        totalItems: 1,
        books: [sampleProviderBook()],
      });

      const result = await service.search({
        q: 'dune',
        maxResults: 20,
        startIndex: 0,
      });

      expect(googleBooks.search).toHaveBeenCalledWith({
        query: 'dune',
        maxResults: 20,
        startIndex: 0,
        language: undefined,
      });
      expect(prisma.book.create).not.toHaveBeenCalled();
      expect(result).toEqual({
        totalItems: 1,
        books: [
          expect.objectContaining({
            providerVolumeId: 'vol-1',
            title: 'Dune',
            isbn13: '9780441172719',
          }),
        ],
      });
    });

    it('applies catalog cover overrides onto provider search results', async () => {
      googleBooks.search.mockResolvedValue({
        totalItems: 1,
        books: [sampleProviderBook()],
      });
      prisma.book.findMany.mockResolvedValue([
        {
          providerVolumeId: 'vol-1',
          coverOverrideUrl: 'https://cdn.example.com/override.jpg',
        },
      ]);

      const result = await service.search({
        q: 'dune',
        maxResults: 20,
        startIndex: 0,
      });

      expect(result.books[0].coverImageUrl).toBe(
        'https://cdn.example.com/override.jpg',
      );
    });

    it('maps provider timeout to Gateway Timeout', async () => {
      googleBooks.search.mockRejectedValue(new GoogleBooksError('TIMEOUT'));
      await expect(
        service.search({ q: 'dune', maxResults: 20, startIndex: 0 }),
      ).rejects.toBeInstanceOf(GatewayTimeoutException);
    });

    it('maps provider network failure to Bad Gateway', async () => {
      googleBooks.search.mockRejectedValue(new GoogleBooksError('NETWORK'));
      await expect(
        service.search({ q: 'dune', maxResults: 20, startIndex: 0 }),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });
  });

  describe('discovery', () => {
    it('returns the default curated sections', async () => {
      googleBooks.search.mockImplementation(async ({ query }) => ({
        totalItems: 1,
        books: [sampleProviderBook({ title: String(query) })],
      }));

      const result = await service.discovery({});

      expect(result.sections).toHaveLength(DEFAULT_DISCOVERY_SECTIONS.length);
      expect(result.sections.every((s) => s.status === 'ok')).toBe(true);
      expect(result.sections[0]).toMatchObject({
        id: 'popular-fiction',
        title: 'Popular Fiction',
      });
      expect(prisma.book.create).not.toHaveBeenCalled();
    });

    it('filters sections by genres', async () => {
      googleBooks.search.mockResolvedValue({
        totalItems: 0,
        books: [],
      });

      const result = await service.discovery({ genres: 'fantasy,romance' });

      expect(result.sections.map((s) => s.id)).toEqual(['fantasy', 'romance']);
      expect(googleBooks.search).toHaveBeenCalledTimes(2);
    });

    it('keeps successful sections when one section fails', async () => {
      googleBooks.search.mockImplementation(async ({ query }) => {
        if (String(query).includes('fantasy')) {
          throw new GoogleBooksError('NETWORK');
        }
        return { totalItems: 1, books: [sampleProviderBook()] };
      });

      const result = await service.discovery({
        genres: 'fantasy,romance',
      });

      expect(result.sections).toEqual([
        expect.objectContaining({
          id: 'fantasy',
          status: 'unavailable',
          books: [],
        }),
        expect.objectContaining({
          id: 'romance',
          status: 'ok',
          books: [expect.objectContaining({ title: 'Dune' })],
        }),
      ]);
    });

    it('serves a cached discovery response on the second call', async () => {
      googleBooks.search.mockResolvedValue({
        totalItems: 1,
        books: [sampleProviderBook()],
      });

      const first = await service.discovery({ genres: 'fantasy' });
      const second = await service.discovery({ genres: 'fantasy' });

      expect(second).toEqual(first);
      expect(googleBooks.search).toHaveBeenCalledTimes(1);
    });

    it('does not cache a fully unavailable discovery response', async () => {
      googleBooks.search.mockRejectedValue(new GoogleBooksError('NETWORK'));

      await service.discovery({ genres: 'fantasy' });
      await service.discovery({ genres: 'fantasy' });

      expect(googleBooks.search).toHaveBeenCalledTimes(2);
    });
  });

  describe('getById', () => {
    it('returns a stored book with effective cover fields', async () => {
      const stored = sampleStoredBook({
        coverOverrideUrl: 'https://cdn.example.com/override.jpg',
      });
      prisma.book.findUnique.mockResolvedValue(stored);

      await expect(
        service.getById('0192f5a0-0000-7000-8000-000000000001'),
      ).resolves.toEqual({
        ...stored,
        coverImageUrl: 'https://cdn.example.com/override.jpg',
        providerCoverImageUrl: 'https://books.google.com/cover',
        coverOverrideUrl: 'https://cdn.example.com/override.jpg',
      });
      expect(googleBooks.getVolume).not.toHaveBeenCalled();
    });

    it('throws NotFound when missing', async () => {
      prisma.book.findUnique.mockResolvedValue(null);
      await expect(
        service.getById('0192f5a0-0000-7000-8000-000000000099'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getGoogleBooksVolume', () => {
    it('returns a provider volume without saving', async () => {
      googleBooks.getVolume.mockResolvedValue(sampleProviderBook());
      const result = await service.getGoogleBooksVolume('vol-1');
      expect(result.providerVolumeId).toBe('vol-1');
      expect(prisma.book.create).not.toHaveBeenCalled();
    });

    it('maps NOT_FOUND to NotFoundException', async () => {
      googleBooks.getVolume.mockRejectedValue(
        new GoogleBooksError('NOT_FOUND', 404),
      );
      await expect(
        service.getGoogleBooksVolume('missing'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('importGoogleBooksVolume', () => {
    it('creates a new book when none exists', async () => {
      const stored = sampleStoredBook();
      googleBooks.getVolume.mockResolvedValue(sampleProviderBook());
      prisma.book.findUnique.mockResolvedValue(null);
      prisma.book.findFirst.mockResolvedValue(null);
      prisma.book.create.mockResolvedValue(stored);

      const result = await service.importGoogleBooksVolume('vol-1');

      expect(result).toEqual({
        created: true,
        book: expect.objectContaining({
          id: stored.id,
          coverImageUrl: stored.coverImageUrl,
          providerCoverImageUrl: stored.coverImageUrl,
          coverOverrideUrl: null,
        }),
      });
      expect(prisma.book.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            provider: BookProvider.GOOGLE_BOOKS,
            providerVolumeId: 'vol-1',
            isbn13: '9780441172719',
            coverImageUrl: 'https://books.google.com/cover',
          }),
        }),
      );
      expect(prisma.book.create.mock.calls[0][0].data).not.toHaveProperty(
        'coverOverrideUrl',
      );
    });

    it('returns an existing provider-volume match without inserting', async () => {
      const stored = sampleStoredBook();
      googleBooks.getVolume.mockResolvedValue(sampleProviderBook());
      prisma.book.findUnique.mockResolvedValue(stored);

      const result = await service.importGoogleBooksVolume('vol-1');

      expect(result.created).toBe(false);
      expect(result.book.id).toBe(stored.id);
      expect(prisma.book.create).not.toHaveBeenCalled();
      expect(prisma.book.findFirst).not.toHaveBeenCalled();
    });

    it('returns an existing ISBN match without overwriting provider cover', async () => {
      const stored = sampleStoredBook({
        providerVolumeId: 'older-volume',
        title: 'Existing Title',
        coverImageUrl: 'https://books.google.com/old-cover',
        coverOverrideUrl: 'https://cdn.example.com/kept.jpg',
      });
      googleBooks.getVolume.mockResolvedValue(
        sampleProviderBook({
          providerVolumeId: 'vol-new',
          title: 'New Title',
          coverImageUrl: 'https://books.google.com/new-cover',
        }),
      );
      prisma.book.findUnique.mockResolvedValue(null);
      prisma.book.findFirst
        .mockResolvedValueOnce(stored) // isbn13
        .mockResolvedValue(null);

      const result = await service.importGoogleBooksVolume('vol-new');

      expect(result.created).toBe(false);
      expect(result.book.title).toBe('Existing Title');
      expect(result.book.providerCoverImageUrl).toBe(
        'https://books.google.com/old-cover',
      );
      expect(result.book.coverImageUrl).toBe('https://cdn.example.com/kept.jpg');
      expect(prisma.book.create).not.toHaveBeenCalled();
      expect(prisma.book.update).not.toHaveBeenCalled();
    });

    it('recovers from a concurrent P2002 by returning the existing row', async () => {
      const stored = sampleStoredBook();
      googleBooks.getVolume.mockResolvedValue(sampleProviderBook());
      prisma.book.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(stored);
      prisma.book.findFirst.mockResolvedValue(null);
      prisma.book.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: '7.10.1',
        }),
      );

      const result = await service.importGoogleBooksVolume('vol-1');

      expect(result.created).toBe(false);
      expect(result.book.id).toBe(stored.id);
    });

    it('maps provider failure during import', async () => {
      googleBooks.getVolume.mockRejectedValue(new GoogleBooksError('NETWORK'));
      await expect(
        service.importGoogleBooksVolume('vol-1'),
      ).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.book.create).not.toHaveBeenCalled();
    });

    it('hides unexpected Prisma failures behind a generic 500', async () => {
      googleBooks.getVolume.mockResolvedValue(sampleProviderBook());
      prisma.book.findUnique.mockResolvedValue(null);
      prisma.book.findFirst.mockResolvedValue(null);
      prisma.book.create.mockRejectedValue(new Error('disk full'));

      await expect(
        service.importGoogleBooksVolume('vol-1'),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    });
  });

  describe('cover reports', () => {
    it('creates a report for an existing bookId', async () => {
      prisma.book.findUnique.mockResolvedValue({ id: sampleStoredBook().id });
      prisma.coverIssueReport.create.mockResolvedValue(sampleReport());

      const result = await service.createCoverReport(USER_ID, {
        bookId: sampleStoredBook().id,
        issueType: 'MISSING',
      });

      expect(result).toMatchObject({
        id: REPORT_ID,
        bookId: sampleStoredBook().id,
        reporterUserId: USER_ID,
        status: 'PENDING',
      });
      expect(googleBooks.getVolume).not.toHaveBeenCalled();
    });

    it('imports by providerVolumeId before creating a report', async () => {
      const stored = sampleStoredBook();
      googleBooks.getVolume.mockResolvedValue(sampleProviderBook());
      prisma.book.findUnique.mockResolvedValue(null);
      prisma.book.findFirst.mockResolvedValue(null);
      prisma.book.create.mockResolvedValue(stored);
      prisma.coverIssueReport.create.mockResolvedValue(
        sampleReport({ bookId: stored.id }),
      );

      const result = await service.createCoverReport(USER_ID, {
        providerVolumeId: 'vol-1',
        issueType: 'INCORRECT',
      });

      expect(prisma.book.create).toHaveBeenCalled();
      expect(result.bookId).toBe(stored.id);
    });

    it('rejects a duplicate pending report with 409', async () => {
      prisma.book.findUnique.mockResolvedValue({ id: sampleStoredBook().id });
      prisma.coverIssueReport.findFirst.mockResolvedValue({ id: REPORT_ID });

      await expect(
        service.createCoverReport(USER_ID, {
          bookId: sampleStoredBook().id,
          issueType: 'MISSING',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.coverIssueReport.create).not.toHaveBeenCalled();
    });

    it('lists only the current user reports', async () => {
      prisma.coverIssueReport.findMany.mockResolvedValue([
        sampleReport({
          book: {
            id: sampleStoredBook().id,
            title: 'Dune',
            authors: ['Frank Herbert'],
            isbn10: '0441172717',
            isbn13: '9780441172719',
            providerVolumeId: 'vol-1',
            coverImageUrl: 'https://books.google.com/cover',
            coverOverrideUrl: null,
            categories: ['Science Fiction'],
          },
        }),
      ]);

      const result = await service.listMyCoverReports(USER_ID);

      expect(prisma.coverIssueReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { reporterUserId: USER_ID },
        }),
      );
      expect(result).toHaveLength(1);
      expect(result[0].reporterUserId).toBe(USER_ID);
    });
  });

  describe('admin cover overrides', () => {
    it('approves a report and sets the override', async () => {
      prisma.coverIssueReport.findUnique.mockResolvedValue(sampleReport());
      prisma.book.update.mockResolvedValue({ id: sampleStoredBook().id });
      prisma.coverIssueReport.update.mockResolvedValue(
        sampleReport({
          status: 'APPROVED',
          reviewedByUserId: ADMIN_ID,
          reviewedAt: new Date('2026-01-03T00:00:00.000Z'),
          book: {
            id: sampleStoredBook().id,
            title: 'Dune',
            authors: ['Frank Herbert'],
            isbn10: '0441172717',
            isbn13: '9780441172719',
            providerVolumeId: 'vol-1',
            coverImageUrl: 'https://books.google.com/cover',
            coverOverrideUrl: 'https://cdn.example.com/override.jpg',
            categories: ['Science Fiction'],
          },
        }),
      );

      const result = await service.reviewCoverReport(REPORT_ID, ADMIN_ID, {
        decision: 'APPROVE',
        coverOverrideUrl: 'https://cdn.example.com/override.jpg',
      });

      expect(prisma.book.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            coverOverrideUrl: 'https://cdn.example.com/override.jpg',
          },
        }),
      );
      expect(result.status).toBe('APPROVED');
      expect(result.book?.coverImageUrl).toBe(
        'https://cdn.example.com/override.jpg',
      );
    });

    it('rejects a report without changing the override', async () => {
      prisma.coverIssueReport.findUnique.mockResolvedValue(sampleReport());
      prisma.coverIssueReport.update.mockResolvedValue(
        sampleReport({
          status: 'REJECTED',
          reviewedByUserId: ADMIN_ID,
          reviewedAt: new Date('2026-01-03T00:00:00.000Z'),
        }),
      );

      const result = await service.reviewCoverReport(REPORT_ID, ADMIN_ID, {
        decision: 'REJECT',
        coverOverrideUrl: 'https://cdn.example.com/ignored.jpg',
      });

      expect(prisma.book.update).not.toHaveBeenCalled();
      expect(result.status).toBe('REJECTED');
    });

    it('sets and clears cover overrides directly', async () => {
      prisma.book.findUnique.mockResolvedValue({ id: sampleStoredBook().id });
      prisma.book.update.mockResolvedValue(
        sampleStoredBook({
          coverOverrideUrl: 'https://cdn.example.com/override.jpg',
        }),
      );

      const set = await service.setCoverOverride(sampleStoredBook().id, {
        coverOverrideUrl: 'https://cdn.example.com/override.jpg',
      });
      expect(set.book.coverImageUrl).toBe(
        'https://cdn.example.com/override.jpg',
      );

      prisma.book.update.mockResolvedValue(
        sampleStoredBook({ coverOverrideUrl: null }),
      );
      const cleared = await service.setCoverOverride(sampleStoredBook().id, {
        coverOverrideUrl: null,
      });
      expect(cleared.book.coverImageUrl).toBe('https://books.google.com/cover');
      expect(cleared.book.coverOverrideUrl).toBeNull();
    });
  });
});
