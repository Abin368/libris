import { Inject, Injectable, Logger } from '@nestjs/common';

import { BookCatalogClient } from '../book-catalog/book-catalog.client.js';
import {
  Prisma,
  ReadingStatus,
  type LibraryEntry,
} from '../generated/prisma/client.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateLibraryEntryDto } from './dto/create-library-entry.dto.js';
import type {
  LibraryCountsResponse,
  LibraryListResponse,
} from './dto/library-response.dto.js';
import { toLibraryEntryResponse } from './dto/library-response.dto.js';
import type { ListLibraryQuery } from './dto/library-params.dto.js';
import type { UpdateLibraryProgressDto } from './dto/update-library-progress.dto.js';
import type { UpdateLibraryStatusDto } from './dto/update-library-status.dto.js';
import { toBookAddedToLibraryOutboxEvent } from './events/book-added-to-library.event.js';
import { toBookCompletedOutboxEvent } from './events/book-completed.event.js';
import { toReadingProgressUpdatedOutboxEvent } from './events/reading-progress-updated.event.js';
import { toReadingStartedOutboxEvent } from './events/reading-started.event.js';
import {
  libraryEntryConflict,
  libraryEntryNotFound,
  progressAboveTotal,
  rethrowAsBookCatalogHttpException,
} from './library.errors.js';

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

function libraryEventBase(entry: Pick<LibraryEntry, 'id' | 'userId' | 'bookId'>) {
  return {
    userId: entry.userId,
    bookId: entry.bookId,
    libraryEntryId: entry.id,
  };
}

@Injectable()
export class LibraryService {
  private readonly logger = new Logger(LibraryService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(BookCatalogClient)
    private readonly bookCatalog: BookCatalogClient,
    @Inject(OutboxWriterService)
    private readonly outbox: OutboxWriterService,
  ) {}

  async add(
    userId: string,
    dto: CreateLibraryEntryDto,
    authorization: string,
  ): Promise<LibraryEntry> {
    let catalogBook;
    try {
      catalogBook = await this.bookCatalog.getBookById(
        dto.bookId,
        authorization,
      );
    } catch (error) {
      rethrowAsBookCatalogHttpException(error);
    }

    const dates = initialDatesForStatus(dto.status);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.libraryEntry.create({
          data: {
            userId,
            bookId: catalogBook.id,
            status: dto.status,
            currentPage: 0,
            totalPagesSnapshot: catalogBook.pageCount,
            startedAt: dates.startedAt,
            completedAt: dates.completedAt,
          },
        });

        const base = libraryEventBase(created);
        await this.outbox.enqueue(
          tx,
          toBookAddedToLibraryOutboxEvent({
            ...base,
            status: created.status,
          }),
        );
        if (created.status === ReadingStatus.CURRENTLY_READING) {
          await this.outbox.enqueue(tx, toReadingStartedOutboxEvent(base));
        }
        if (created.status === ReadingStatus.READ) {
          await this.outbox.enqueue(tx, toBookCompletedOutboxEvent(base));
        }

        return created;
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw libraryEntryConflict();
      }
      this.logger.error('Failed to create library entry');
      throw error;
    }
  }

  async list(
    userId: string,
    query: ListLibraryQuery,
  ): Promise<LibraryListResponse> {
    const where: Prisma.LibraryEntryWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.libraryEntry.count({ where }),
      this.prisma.libraryEntry.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: query.limit,
        skip: query.offset,
      }),
    ]);

    return {
      items: rows.map(toLibraryEntryResponse),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async getById(userId: string, id: string): Promise<LibraryEntry> {
    const entry = await this.prisma.libraryEntry.findFirst({
      where: { id, userId },
    });
    if (!entry) {
      throw libraryEntryNotFound();
    }
    return entry;
  }

  async updateStatus(
    userId: string,
    id: string,
    dto: UpdateLibraryStatusDto,
  ): Promise<LibraryEntry> {
    const existing = await this.getById(userId, id);
    if (existing.status === dto.status) {
      return existing;
    }

    const patch = statusTransitionPatch(existing, dto.status);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.libraryEntry.update({
        where: { id: existing.id },
        data: {
          status: dto.status,
          ...patch,
        },
      });

      const base = libraryEventBase(updated);
      if (
        updated.status === ReadingStatus.CURRENTLY_READING &&
        existing.status !== ReadingStatus.CURRENTLY_READING
      ) {
        await this.outbox.enqueue(tx, toReadingStartedOutboxEvent(base));
      }
      if (
        updated.status === ReadingStatus.READ &&
        existing.status !== ReadingStatus.READ
      ) {
        await this.outbox.enqueue(tx, toBookCompletedOutboxEvent(base));
      }

      return updated;
    });
  }

  async updateProgress(
    userId: string,
    id: string,
    dto: UpdateLibraryProgressDto,
  ): Promise<LibraryEntry> {
    const existing = await this.getById(userId, id);

    if (
      existing.totalPagesSnapshot !== null &&
      dto.currentPage > existing.totalPagesSnapshot
    ) {
      throw progressAboveTotal();
    }

    if (dto.currentPage === existing.currentPage) {
      return existing;
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.libraryEntry.update({
        where: { id: existing.id },
        data: { currentPage: dto.currentPage },
      });

      await this.outbox.enqueue(
        tx,
        toReadingProgressUpdatedOutboxEvent({
          ...libraryEventBase(updated),
          currentPage: updated.currentPage,
          totalPagesSnapshot: updated.totalPagesSnapshot,
        }),
      );

      return updated;
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    const result = await this.prisma.libraryEntry.deleteMany({
      where: { id, userId },
    });
    if (result.count === 0) {
      throw libraryEntryNotFound();
    }
  }

  async counts(userId: string): Promise<LibraryCountsResponse> {
    const [total, wantToRead, currentlyReading, read] =
      await this.prisma.$transaction([
        this.prisma.libraryEntry.count({ where: { userId } }),
        this.prisma.libraryEntry.count({
          where: { userId, status: ReadingStatus.WANT_TO_READ },
        }),
        this.prisma.libraryEntry.count({
          where: { userId, status: ReadingStatus.CURRENTLY_READING },
        }),
        this.prisma.libraryEntry.count({
          where: { userId, status: ReadingStatus.READ },
        }),
      ]);

    return { total, wantToRead, currentlyReading, read };
  }
}

function initialDatesForStatus(status: ReadingStatus): {
  startedAt: Date | null;
  completedAt: Date | null;
} {
  const now = new Date();
  switch (status) {
    case ReadingStatus.CURRENTLY_READING:
      return { startedAt: now, completedAt: null };
    case ReadingStatus.READ:
      return { startedAt: now, completedAt: now };
    default:
      return { startedAt: null, completedAt: null };
  }
}

/**
 * Status transition side effects. Historical dates are preserved unless the
 * transition explicitly clears completedAt when returning to WANT_TO_READ.
 */
export function statusTransitionPatch(
  existing: Pick<LibraryEntry, 'startedAt' | 'completedAt'>,
  next: ReadingStatus,
): {
  startedAt?: Date | null;
  completedAt?: Date | null;
} {
  const now = new Date();

  switch (next) {
    case ReadingStatus.CURRENTLY_READING:
      return {
        startedAt: existing.startedAt ?? now,
      };
    case ReadingStatus.READ:
      return {
        startedAt: existing.startedAt ?? now,
        completedAt: existing.completedAt ?? now,
      };
    case ReadingStatus.WANT_TO_READ:
      return {
        completedAt: null,
      };
    default: {
      const _exhaustive: never = next;
      return _exhaustive;
    }
  }
}