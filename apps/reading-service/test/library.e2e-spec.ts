import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { BookCatalogClient } from './../src/book-catalog/book-catalog.client.js';
import { BookCatalogError } from './../src/book-catalog/book-catalog.errors.js';
import {
  PrismaClient,
  ReadingStatus,
  type LibraryEntry,
} from './../src/generated/prisma/client.js';
import { LibraryService } from './../src/library/library.service.js';
import { e2eKeys } from './support/e2e-keys.js';
import {
  signTestToken,
  TEST_USER_ID,
} from './support/jwt-test-keys.js';

const bookId = '11111111-1111-7111-8111-111111111111';
const entryId = '22222222-2222-7222-8222-222222222222';
const otherEntryId = '33333333-3333-7333-8333-333333333333';

function sampleEntry(overrides: Partial<LibraryEntry> = {}): LibraryEntry {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: entryId,
    userId: TEST_USER_ID,
    bookId,
    status: ReadingStatus.WANT_TO_READ,
    currentPage: 0,
    totalPagesSnapshot: 200,
    startedAt: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Library API (e2e)', () => {
  let app: NestFastifyApplication;
  let library: {
    add: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    getById: ReturnType<typeof vi.fn>;
    updateStatus: ReturnType<typeof vi.fn>;
    updateProgress: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    counts: ReturnType<typeof vi.fn>;
  };
  let bookCatalog: {
    getBookById: ReturnType<typeof vi.fn>;
  };

  const authHeader = () => `Bearer ${signTestToken(e2eKeys.privateKey)}`;
  const otherAuthHeader = () =>
    `Bearer ${signTestToken(e2eKeys.privateKey, {
      subject: '0192f5a0-0000-7000-8000-000000000099',
    })}`;

  beforeAll(async () => {
    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);

    library = {
      add: vi.fn(),
      list: vi.fn(),
      getById: vi.fn(),
      updateStatus: vi.fn(),
      updateProgress: vi.fn(),
      remove: vi.fn(),
      counts: vi.fn(),
    };
    bookCatalog = {
      getBookById: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(LibraryService)
      .useValue(library)
      .overrideProvider(BookCatalogClient)
      .useValue(bookCatalog)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);
  });

  const http = () => request(app.getHttpServer());

  it('rejects unauthenticated requests', async () => {
    await http().get('/library').expect(401);
  });

  it('adds a library entry', async () => {
    library.add.mockResolvedValue(sampleEntry());

    const response = await http()
      .post('/library')
      .set('Authorization', authHeader())
      .send({ bookId, status: 'WANT_TO_READ' })
      .expect(201);

    expect(response.body).toEqual(
      expect.objectContaining({
        id: entryId,
        bookId,
        status: 'WANT_TO_READ',
        currentPage: 0,
        totalPagesSnapshot: 200,
      }),
    );
    expect(library.add).toHaveBeenCalledWith(
      TEST_USER_ID,
      { bookId, status: 'WANT_TO_READ' },
      expect.stringMatching(/^Bearer /),
    );
  });

  it('lists entries with pagination metadata', async () => {
    library.list.mockResolvedValue({
      items: [
        {
          id: entryId,
          bookId,
          status: 'WANT_TO_READ',
          currentPage: 0,
          totalPagesSnapshot: 200,
          startedAt: null,
          completedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });

    const response = await http()
      .get('/library')
      .set('Authorization', authHeader())
      .expect(200);

    expect(response.body.total).toBe(1);
    expect(response.body.items).toHaveLength(1);
  });

  it('returns dashboard counts', async () => {
    library.counts.mockResolvedValue({
      total: 3,
      wantToRead: 1,
      currentlyReading: 1,
      read: 1,
    });

    const response = await http()
      .get('/library/counts')
      .set('Authorization', authHeader())
      .expect(200);

    expect(response.body).toEqual({
      total: 3,
      wantToRead: 1,
      currentlyReading: 1,
      read: 1,
    });
  });

  it('gets, updates status/progress and deletes an owned entry', async () => {
    library.getById.mockResolvedValue(sampleEntry());
    library.updateStatus.mockResolvedValue(
      sampleEntry({ status: ReadingStatus.CURRENTLY_READING }),
    );
    library.updateProgress.mockResolvedValue(
      sampleEntry({
        status: ReadingStatus.CURRENTLY_READING,
        currentPage: 42,
      }),
    );
    library.remove.mockResolvedValue(undefined);

    await http()
      .get(`/library/${entryId}`)
      .set('Authorization', authHeader())
      .expect(200);

    await http()
      .patch(`/library/${entryId}/status`)
      .set('Authorization', authHeader())
      .send({ status: 'CURRENTLY_READING' })
      .expect(200);

    await http()
      .patch(`/library/${entryId}/progress`)
      .set('Authorization', authHeader())
      .send({ currentPage: 42 })
      .expect(200);

    await http()
      .delete(`/library/${entryId}`)
      .set('Authorization', authHeader())
      .expect(204);
  });

  it('returns 404 for another user\'s entry operations', async () => {
    const { libraryEntryNotFound } = await import(
      './../src/library/library.errors.js'
    );
    library.getById.mockRejectedValue(libraryEntryNotFound());
    library.updateStatus.mockRejectedValue(libraryEntryNotFound());
    library.remove.mockRejectedValue(libraryEntryNotFound());

    await http()
      .get(`/library/${otherEntryId}`)
      .set('Authorization', otherAuthHeader())
      .expect(404);

    await http()
      .patch(`/library/${otherEntryId}/status`)
      .set('Authorization', otherAuthHeader())
      .send({ status: 'READ' })
      .expect(404);

    await http()
      .delete(`/library/${otherEntryId}`)
      .set('Authorization', otherAuthHeader())
      .expect(404);
  });

  it('rejects invalid progress payloads', async () => {
    await http()
      .patch(`/library/${entryId}/progress`)
      .set('Authorization', authHeader())
      .send({ currentPage: -1 })
      .expect(400);
  });
});

describe('LibraryService catalog failures (e2e wiring)', () => {
  it('exposes BookCatalogError codes used by the service mapper', () => {
    expect(new BookCatalogError('NOT_FOUND').code).toBe('NOT_FOUND');
    expect(new BookCatalogError('TIMEOUT').code).toBe('TIMEOUT');
  });
});
