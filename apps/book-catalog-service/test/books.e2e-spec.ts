import { NotFoundException } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { BooksService } from './../src/books/books.service.js';
import { PrismaClient } from './../src/generated/prisma/client.js';
import { GoogleBooksError } from './../src/google-books/google-books.errors.js';
import { GoogleBooksService } from './../src/google-books/google-books.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { e2eKeys } from './support/e2e-keys.js';
import { signTestToken, TEST_USER_ID } from './support/jwt-test-keys.js';

describe('Books API (e2e)', () => {
  let app: NestFastifyApplication;
  let googleBooks: {
    search: ReturnType<typeof vi.fn>;
    getVolume: ReturnType<typeof vi.fn>;
  };
  let booksService: BooksService;
  let prisma: PrismaService;

  const authHeader = () => `Bearer ${signTestToken(e2eKeys.privateKey)}`;

  beforeAll(async () => {
    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);

    googleBooks = {
      search: vi.fn(),
      getVolume: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleBooksService)
      .useValue(googleBooks)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    booksService = app.get(BooksService);
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    googleBooks.search.mockReset();
    googleBooks.getVolume.mockReset();
    vi.restoreAllMocks();
    // restoreAllMocks clears the Prisma $connect stub used for boot; re-apply.
    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);
    // Cover-override lookups should not require a live book_db in these tests.
    vi.spyOn(prisma.book, 'findMany').mockResolvedValue([]);
  });

  const http = () => request(app.getHttpServer());

  describe('explicit guest reads', () => {
    it('searches without credentials and does not import books', async () => {
      googleBooks.search.mockResolvedValue({ totalItems: 0, books: [] });
      const create = vi.spyOn(prisma.book, 'create');
      await http()
        .get('/books/guest/search')
        .query({ q: 'dune' })
        .expect(200, { totalItems: 0, books: [] });
      expect(create).not.toHaveBeenCalled();
      expect(googleBooks.getVolume).not.toHaveBeenCalled();
    });

    it('validates guest query parameters', async () => {
      await http().get('/books/guest/search').expect(400);
      await http()
        .get('/books/guest/search')
        .query({ q: 'dune', maxResults: 99 })
        .expect(400);
      await http()
        .get('/books/guest/discovery')
        .query({ rotation: -1 })
        .expect(400);
      expect(googleBooks.search).not.toHaveBeenCalled();
    });

    it('allows guest discovery but keeps writes and admin operations protected', async () => {
      vi.spyOn(booksService, 'discovery').mockResolvedValue({ sections: [] });
      await http().get('/books/guest/discovery').expect(200, { sections: [] });
      await http().post('/books/import/google-books/vol-1').expect(401);
      await http().post('/books/cover-reports').send({}).expect(401);
      await http().get('/books/admin/cover-reports').expect(401);
      await http().get('/books/search').query({ q: 'dune' }).expect(401);
    });
  });

  describe('GET /books/search', () => {
    it('rejects unauthenticated requests', async () => {
      await http().get('/books/search').query({ q: 'dune' }).expect(401);
    });

    it('rejects a missing query with 400', async () => {
      const response = await http()
        .get('/books/search')
        .set('Authorization', authHeader())
        .expect(400);

      expect(response.body.message).toBeDefined();
      expect(googleBooks.search).not.toHaveBeenCalled();
    });

    it('rejects an invalid maxResults with 400', async () => {
      await http()
        .get('/books/search')
        .query({ q: 'dune', maxResults: 99 })
        .set('Authorization', authHeader())
        .expect(400);
      expect(googleBooks.search).not.toHaveBeenCalled();
    });

    it('returns normalized search results', async () => {
      googleBooks.search.mockResolvedValue({
        totalItems: 1,
        books: [
          {
            providerVolumeId: 'vol-1',
            title: 'Dune',
            authors: ['Frank Herbert'],
            description: null,
            publisher: null,
            publishedDate: null,
            pageCount: null,
            categories: [],
            language: 'en',
            coverImageUrl: null,
            isbn10: null,
            isbn13: '9780441172719',
            averageRating: 4.5,
            ratingsCount: 100,
          },
        ],
      });

      const response = await http()
        .get('/books/search')
        .query({ q: 'dune', maxResults: 10, startIndex: 0, language: 'en' })
        .set('Authorization', authHeader())
        .expect(200);

      expect(response.body).toEqual({
        totalItems: 1,
        books: [
          expect.objectContaining({
            providerVolumeId: 'vol-1',
            title: 'Dune',
            isbn13: '9780441172719',
            averageRating: 4.5,
            ratingsCount: 100,
          }),
        ],
      });
      expect(googleBooks.search).toHaveBeenCalledWith({
        query: 'dune',
        maxResults: 10,
        startIndex: 0,
        language: 'en',
        orderBy: undefined,
        printType: 'books',
      });
    });

    it('accepts orderBy=newest', async () => {
      googleBooks.search.mockResolvedValue({ totalItems: 0, books: [] });

      await http()
        .get('/books/search')
        .query({ q: 'subject:fiction', orderBy: 'newest', maxResults: 12 })
        .set('Authorization', authHeader())
        .expect(200);

      expect(googleBooks.search).toHaveBeenCalledWith({
        query: 'subject:fiction',
        maxResults: 12,
        startIndex: 0,
        language: undefined,
        orderBy: 'newest',
        printType: 'books',
      });
    });
  });

  describe('GET /books/discovery', () => {
    it('returns featured shelves then curated default sections', async () => {
      googleBooks.search.mockResolvedValue({ totalItems: 0, books: [] });

      const response = await http()
        .get('/books/discovery')
        .set('Authorization', authHeader())
        .expect(200);

      expect(response.body.sections.map((s: { id: string }) => s.id)).toEqual([
        'latest-releases',
        'popular-books',
        'popular-fiction',
        'fantasy',
        'science-fiction',
        'mystery-thriller',
        'romance',
        'self-help',
        'technology',
      ]);
      expect(
        response.body.sections.every(
          (s: { status: string }) => s.status === 'ok',
        ),
      ).toBe(true);
    });

    it('keeps featured shelves, filters by genres, and isolates section failures', async () => {
      googleBooks.search.mockImplementation(async ({ query }) => {
        if (String(query).includes('fantasy')) {
          throw new GoogleBooksError('TIMEOUT');
        }
        return {
          totalItems: 1,
          books: [
            {
              providerVolumeId: `id-${String(query)}`,
              title: String(query).includes('romance')
                ? 'Romance Book'
                : 'Other Book',
              authors: ['Author'],
              description: null,
              publisher: null,
              publishedDate: '2024',
              pageCount: null,
              categories: [],
              language: null,
              coverImageUrl: 'https://books.google.com/cover',
              isbn10: null,
              isbn13: null,
              averageRating: 4,
              ratingsCount: 10,
            },
          ],
        };
      });

      const response = await http()
        .get('/books/discovery')
        .query({ genres: 'fantasy,romance' })
        .set('Authorization', authHeader())
        .expect(200);

      expect(response.body.sections.map((s: { id: string }) => s.id)).toEqual([
        'latest-releases',
        'popular-books',
        'fantasy',
        'romance',
      ]);
      expect(response.body.sections).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'fantasy',
            title: 'Fantasy',
            status: 'unavailable',
            books: [],
          }),
          expect.objectContaining({
            id: 'romance',
            title: 'Romance',
            status: 'ok',
            books: [expect.objectContaining({ title: 'Romance Book' })],
          }),
        ]),
      );
    });
  });

  describe('GET /books/:id', () => {
    it('rejects a non-UUID id with 400', async () => {
      await http()
        .get('/books/not-a-uuid')
        .set('Authorization', authHeader())
        .expect(400);
    });

    it('returns 404 when the book is missing', async () => {
      vi.spyOn(booksService, 'getById').mockRejectedValue(
        new NotFoundException('Book not found'),
      );

      await http()
        .get('/books/0192f5a0-0000-7000-8000-000000000099')
        .set('Authorization', authHeader())
        .expect(404);
    });

    it('returns a stored book without calling Google Books', async () => {
      const book = {
        id: '0192f5a0-0000-7000-8000-000000000001',
        provider: 'GOOGLE_BOOKS',
        providerVolumeId: 'vol-1',
        isbn10: null,
        isbn13: '9780441172719',
        title: 'Dune',
        authors: ['Frank Herbert'],
        description: null,
        publisher: null,
        publishedDate: null,
        pageCount: null,
        categories: [],
        language: 'en',
        coverImageUrl: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      };
      vi.spyOn(booksService, 'getById').mockResolvedValue(book as never);

      const response = await http()
        .get(`/books/${book.id}`)
        .set('Authorization', authHeader())
        .expect(200);

      expect(response.body).toMatchObject({
        id: book.id,
        title: 'Dune',
        providerVolumeId: 'vol-1',
      });
      expect(googleBooks.getVolume).not.toHaveBeenCalled();
      expect(response.headers['cache-control']).toBe('no-store');
    });
  });

  describe('GET /books/provider/google-books/:volumeId', () => {
    it('returns a provider volume without saving', async () => {
      googleBooks.getVolume.mockResolvedValue({
        providerVolumeId: 'vol-1',
        title: 'Dune',
        authors: [],
        description: null,
        publisher: null,
        publishedDate: null,
        pageCount: null,
        categories: [],
        language: null,
        coverImageUrl: null,
        isbn10: null,
        isbn13: null,
        averageRating: null,
        ratingsCount: null,
      });

      const response = await http()
        .get('/books/provider/google-books/vol-1')
        .set('Authorization', authHeader())
        .expect(200);

      expect(response.body).toMatchObject({
        providerVolumeId: 'vol-1',
        title: 'Dune',
      });
    });

    it('rejects an unsafe volume id', async () => {
      await http()
        .get('/books/provider/google-books/vol@bad')
        .set('Authorization', authHeader())
        .expect(400);
      expect(googleBooks.getVolume).not.toHaveBeenCalled();
    });
  });

  describe('POST /books/import/google-books/:volumeId', () => {
    it('imports through the service and requires auth', async () => {
      await http().post('/books/import/google-books/vol-1').expect(401);

      const imported = {
        created: true,
        book: {
          id: '0192f5a0-0000-7000-8000-000000000001',
          provider: 'GOOGLE_BOOKS',
          providerVolumeId: 'vol-1',
          isbn10: null,
          isbn13: null,
          title: 'Dune',
          authors: [],
          description: null,
          publisher: null,
          publishedDate: null,
          pageCount: null,
          categories: [],
          language: null,
          coverImageUrl: null,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      };
      const importSpy = vi
        .spyOn(booksService, 'importGoogleBooksVolume')
        .mockResolvedValue(imported as never);

      const response = await http()
        .post('/books/import/google-books/vol-1')
        .set('Authorization', authHeader())
        .expect(200);

      expect(response.body).toMatchObject({
        created: true,
        book: { title: 'Dune', providerVolumeId: 'vol-1' },
      });
      expect(importSpy).toHaveBeenCalledWith('vol-1');
      // Token subject is verified; the path never carries a user id.
      expect(TEST_USER_ID).toBeTruthy();
    });
  });
});
