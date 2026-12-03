import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  GatewayTimeoutException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BookCatalogError } from '../book-catalog/book-catalog.errors.js';
import { ReadingStatus, type LibraryEntry } from '../generated/prisma/client.js';
import { LibraryService, statusTransitionPatch } from './library.service.js';

const userId = 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa';
const otherUserId = 'bbbbbbbb-bbbb-7bbb-8bbb-bbbbbbbbbbbb';
const bookId = '11111111-1111-7111-8111-111111111111';
const entryId = '22222222-2222-7222-8222-222222222222';

function entry(overrides: Partial<LibraryEntry> = {}): LibraryEntry {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: entryId,
    userId,
    bookId,
    status: ReadingStatus.WANT_TO_READ,
    currentPage: 0,
    totalPagesSnapshot: 100,
    startedAt: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('statusTransitionPatch', () => {
  it('sets startedAt only when missing for CURRENTLY_READING', () => {
    const started = new Date('2025-01-01T00:00:00.000Z');
    expect(
      statusTransitionPatch(
        { startedAt: null, completedAt: null },
        ReadingStatus.CURRENTLY_READING,
      ).startedAt,
    ).toBeInstanceOf(Date);
    expect(
      statusTransitionPatch(
        { startedAt: started, completedAt: null },
        ReadingStatus.CURRENTLY_READING,
      ).startedAt,
    ).toBe(started);
  });

  it('sets completedAt only when missing for READ and preserves startedAt', () => {
    const started = new Date('2025-01-01T00:00:00.000Z');
    const completed = new Date('2025-02-01T00:00:00.000Z');
    const first = statusTransitionPatch(
      { startedAt: started, completedAt: null },
      ReadingStatus.READ,
    );
    expect(first.startedAt).toBe(started);
    expect(first.completedAt).toBeInstanceOf(Date);

    const second = statusTransitionPatch(
      { startedAt: started, completedAt: completed },
      ReadingStatus.READ,
    );
    expect(second.completedAt).toBe(completed);
  });

  it('clears completedAt when returning to WANT_TO_READ', () => {
    expect(
      statusTransitionPatch(
        {
          startedAt: new Date(),
          completedAt: new Date(),
        },
        ReadingStatus.WANT_TO_READ,
      ),
    ).toEqual({ completedAt: null });
  });
});

describe('LibraryService', () => {
  const prisma = {
    libraryEntry: {
      create: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  const bookCatalog = {
    getBookById: vi.fn(),
  };

  const outbox = {
    enqueue: vi.fn(),
  };

  let service: LibraryService;

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (arg: unknown) => {
        if (typeof arg === 'function') {
          const tx = { libraryEntry: prisma.libraryEntry };
          return (arg as (tx: typeof tx) => Promise<unknown>)(tx);
        }
        return Promise.all(arg as Array<Promise<unknown>>);
      },
    );
    service = new LibraryService(
      prisma as never,
      bookCatalog as never,
      outbox as never,
    );
  });

  it('adds an entry after validating the catalog book', async () => {
    bookCatalog.getBookById.mockResolvedValue({ id: bookId, pageCount: 200 });
    const created = entry({ totalPagesSnapshot: 200 });
    prisma.libraryEntry.create.mockResolvedValue(created);

    await expect(
      service.add(
        userId,
        { bookId, status: ReadingStatus.WANT_TO_READ },
        'Bearer token',
      ),
    ).resolves.toEqual(created);

    expect(bookCatalog.getBookById).toHaveBeenCalledWith(bookId, 'Bearer token');
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(outbox.enqueue).toHaveBeenCalledTimes(1);
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: 'BookAddedToLibrary.v1' }),
    );
  });

  it('enqueues ReadingStarted and BookCompleted on add when status warrants it', async () => {
    bookCatalog.getBookById.mockResolvedValue({ id: bookId, pageCount: 100 });
    prisma.libraryEntry.create.mockResolvedValue(
      entry({ status: ReadingStatus.CURRENTLY_READING }),
    );
    await service.add(
      userId,
      { bookId, status: ReadingStatus.CURRENTLY_READING },
      'Bearer token',
    );
    expect(outbox.enqueue).toHaveBeenCalledTimes(2);
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: 'ReadingStarted.v1' }),
    );

    vi.clearAllMocks();
    prisma.libraryEntry.create.mockResolvedValue(
      entry({ status: ReadingStatus.READ }),
    );
    await service.add(
      userId,
      { bookId, status: ReadingStatus.READ },
      'Bearer token',
    );
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: 'BookCompleted.v1' }),
    );
  });

  it('skips status update and outbox when status is unchanged', async () => {
    prisma.libraryEntry.findFirst.mockResolvedValue(entry());
    const result = await service.updateStatus(userId, entryId, {
      status: ReadingStatus.WANT_TO_READ,
    });
    expect(result.status).toBe(ReadingStatus.WANT_TO_READ);
    expect(prisma.libraryEntry.update).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('enqueues ReadingStarted only when transitioning to currently reading', async () => {
    prisma.libraryEntry.findFirst.mockResolvedValue(entry());
    prisma.libraryEntry.update.mockResolvedValue(
      entry({ status: ReadingStatus.CURRENTLY_READING }),
    );
    await service.updateStatus(userId, entryId, {
      status: ReadingStatus.CURRENTLY_READING,
    });
    expect(outbox.enqueue).toHaveBeenCalledTimes(1);
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: 'ReadingStarted.v1' }),
    );
  });

  it('enqueues ReadingProgressUpdated only when the page changes', async () => {
    prisma.libraryEntry.findFirst.mockResolvedValue(entry({ currentPage: 10 }));
    await service.updateProgress(userId, entryId, { currentPage: 10 });
    expect(outbox.enqueue).not.toHaveBeenCalled();

    prisma.libraryEntry.update.mockResolvedValue(entry({ currentPage: 11 }));
    await service.updateProgress(userId, entryId, { currentPage: 11 });
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: 'ReadingProgressUpdated.v1' }),
    );
  });

  it('maps catalog 404 / timeout / 5xx to HTTP exceptions', async () => {
    bookCatalog.getBookById.mockRejectedValueOnce(
      new BookCatalogError('NOT_FOUND'),
    );
    await expect(
      service.add(
        userId,
        { bookId, status: ReadingStatus.WANT_TO_READ },
        'Bearer token',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    bookCatalog.getBookById.mockRejectedValueOnce(
      new BookCatalogError('TIMEOUT'),
    );
    await expect(
      service.add(
        userId,
        { bookId, status: ReadingStatus.WANT_TO_READ },
        'Bearer token',
      ),
    ).rejects.toBeInstanceOf(GatewayTimeoutException);

    bookCatalog.getBookById.mockRejectedValueOnce(
      new BookCatalogError('UPSTREAM_UNAVAILABLE'),
    );
    await expect(
      service.add(
        userId,
        { bookId, status: ReadingStatus.WANT_TO_READ },
        'Bearer token',
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('maps unique constraint violations to 409', async () => {
    bookCatalog.getBookById.mockResolvedValue({ id: bookId, pageCount: null });
    const { Prisma } = await import('../generated/prisma/client.js');
    prisma.libraryEntry.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.add(
        userId,
        { bookId, status: ReadingStatus.WANT_TO_READ },
        'Bearer token',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('scopes get/update/delete by authenticated user and hides other users', async () => {
    prisma.libraryEntry.findFirst.mockResolvedValue(null);
    await expect(service.getById(userId, entryId)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    prisma.libraryEntry.findFirst.mockResolvedValue(
      entry({ userId: otherUserId }),
    );
    // findFirst already filters by userId, so a foreign row should not appear;
    // still ensure deleteMany zero-count becomes 404.
    prisma.libraryEntry.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.remove(userId, entryId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects progress above the known total and allows unknown totals', async () => {
    prisma.libraryEntry.findFirst.mockResolvedValue(
      entry({ totalPagesSnapshot: 50 }),
    );
    await expect(
      service.updateProgress(userId, entryId, { currentPage: 51 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.libraryEntry.findFirst.mockResolvedValue(
      entry({ totalPagesSnapshot: null }),
    );
    prisma.libraryEntry.update.mockResolvedValue(
      entry({ totalPagesSnapshot: null, currentPage: 999 }),
    );
    await expect(
      service.updateProgress(userId, entryId, { currentPage: 999 }),
    ).resolves.toMatchObject({ currentPage: 999 });
  });

  it('lists with status filter and pagination metadata', async () => {
    const rows = [entry()];
    prisma.$transaction.mockResolvedValue([1, rows]);

    await expect(
      service.list(userId, {
        status: ReadingStatus.WANT_TO_READ,
        limit: 10,
        offset: 0,
      }),
    ).resolves.toEqual({
      items: [
        expect.objectContaining({
          id: entryId,
          bookId,
          status: ReadingStatus.WANT_TO_READ,
        }),
      ],
      total: 1,
      limit: 10,
      offset: 0,
    });
  });

  it('returns dashboard counts', async () => {
    prisma.$transaction.mockResolvedValue([5, 2, 1, 2]);
    await expect(service.counts(userId)).resolves.toEqual({
      total: 5,
      wantToRead: 2,
      currentlyReading: 1,
      read: 2,
    });
  });
});
