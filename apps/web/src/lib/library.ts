export type ReadingStatus =
  | 'WANT_TO_READ'
  | 'CURRENTLY_READING'
  | 'READ';

export interface LibraryEntry {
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
  items: LibraryEntry[];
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

export interface CreateLibraryEntryInput {
  bookId: string;
  status?: ReadingStatus;
}

export interface ListLibraryParams {
  status?: ReadingStatus;
  limit?: number;
  offset?: number;
}

export const READING_STATUS_LABELS: Record<ReadingStatus, string> = {
  WANT_TO_READ: 'Want to read',
  CURRENTLY_READING: 'Currently reading',
  READ: 'Read',
};

export function progressPercent(
  currentPage: number,
  totalPages: number | null | undefined,
): number | null {
  if (totalPages == null || totalPages <= 0) {
    return null;
  }
  return Math.min(100, Math.max(0, Math.round((currentPage / totalPages) * 100)));
}
