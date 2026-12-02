import {
  BadGatewayException,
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
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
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
      create: ReturnType<typeof vi.fn>;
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
        create: vi.fn(),
      },
    };
    service = new BooksService(
      googleBooks as unknown as GoogleBooksService,
      prisma as unknown as PrismaService,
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
  });

  describe('getById', () => {
    it('returns a stored book', async () => {
      const stored = sampleStoredBook();
      prisma.book.findUnique.mockResolvedValue(stored);

      await expect(
        service.getById('0192f5a0-0000-7000-8000-000000000001'),
      ).resolves.toEqual(stored);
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

      expect(result).toEqual({ created: true, book: stored });
      expect(prisma.book.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            provider: BookProvider.GOOGLE_BOOKS,
            providerVolumeId: 'vol-1',
            isbn13: '9780441172719',
          }),
        }),
      );
    });

    it('returns an existing provider-volume match without inserting', async () => {
      const stored = sampleStoredBook();
      googleBooks.getVolume.mockResolvedValue(sampleProviderBook());
      prisma.book.findUnique.mockResolvedValue(stored);

      const result = await service.importGoogleBooksVolume('vol-1');

      expect(result).toEqual({ created: false, book: stored });
      expect(prisma.book.create).not.toHaveBeenCalled();
      expect(prisma.book.findFirst).not.toHaveBeenCalled();
    });

    it('returns an existing ISBN match without overwriting', async () => {
      const stored = sampleStoredBook({
        providerVolumeId: 'older-volume',
        title: 'Existing Title',
      });
      googleBooks.getVolume.mockResolvedValue(
        sampleProviderBook({ providerVolumeId: 'vol-new', title: 'New Title' }),
      );
      prisma.book.findUnique.mockResolvedValue(null);
      prisma.book.findFirst
        .mockResolvedValueOnce(stored) // isbn13
        .mockResolvedValue(null);

      const result = await service.importGoogleBooksVolume('vol-new');

      expect(result).toEqual({ created: false, book: stored });
      expect(result.book.title).toBe('Existing Title');
      expect(prisma.book.create).not.toHaveBeenCalled();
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

      expect(result).toEqual({ created: false, book: stored });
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
});
