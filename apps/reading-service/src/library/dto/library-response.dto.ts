import type {
  LibraryEntry,
  ReadingStatus,
} from '../../generated/prisma/client.js';

export interface LibraryEntryResponse {
  id: string;
  bookId: string;
  status: ReadingStatus;
  currentPage: number;
  totalPagesSnapshot: number | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryListResponse {
  items: LibraryEntryResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface LibraryCountsResponse {
  total: number;
  wantToRead: number;
  currentlyReading: number;
  read: number;
}

export function toLibraryEntryResponse(
  entry: LibraryEntry,
): LibraryEntryResponse {
  return {
    id: entry.id,
    bookId: entry.bookId,
    status: entry.status,
    currentPage: entry.currentPage,
    totalPagesSnapshot: entry.totalPagesSnapshot,
    startedAt: entry.startedAt?.toISOString() ?? null,
    completedAt: entry.completedAt?.toISOString() ?? null,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
}
