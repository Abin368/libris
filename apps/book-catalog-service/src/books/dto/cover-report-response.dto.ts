import type {
  CoverIssueStatus,
  CoverIssueType,
} from '../../generated/prisma/client.js';
import { effectiveCoverImageUrl } from '../cover-image-url.js';
import type { StoredBookResponse } from './book-response.dto.js';
import { toStoredBookResponse } from './book-response.dto.js';

export interface CoverReportBookSummary {
  id: string;
  title: string;
  authors: string[];
  isbn10: string | null;
  isbn13: string | null;
  providerVolumeId: string;
  providerCoverImageUrl: string | null;
  coverOverrideUrl: string | null;
  coverImageUrl: string | null;
  categories: string[];
}

export interface CoverIssueReportResponse {
  id: string;
  bookId: string;
  reporterUserId: string;
  issueType: CoverIssueType;
  status: CoverIssueStatus;
  description: string | null;
  suggestedImageUrl: string | null;
  reviewedAt: Date | null;
  reviewedByUserId: string | null;
  reviewNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  book?: CoverReportBookSummary;
}

export interface CoverReportsListResponse {
  items: CoverIssueReportResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface CoverOverrideResponse {
  book: StoredBookResponse;
}

type CoverReportRow = {
  id: string;
  bookId: string;
  reporterUserId: string;
  issueType: CoverIssueType;
  status: CoverIssueStatus;
  description: string | null;
  suggestedImageUrl: string | null;
  reviewedAt: Date | null;
  reviewedByUserId: string | null;
  reviewNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  book?: {
    id: string;
    title: string;
    authors: string[];
    isbn10: string | null;
    isbn13: string | null;
    providerVolumeId: string;
    coverImageUrl: string | null;
    coverOverrideUrl: string | null;
    categories: string[];
  };
};

export function toCoverIssueReportResponse(
  report: CoverReportRow,
): CoverIssueReportResponse {
  return {
    id: report.id,
    bookId: report.bookId,
    reporterUserId: report.reporterUserId,
    issueType: report.issueType,
    status: report.status,
    description: report.description,
    suggestedImageUrl: report.suggestedImageUrl,
    reviewedAt: report.reviewedAt,
    reviewedByUserId: report.reviewedByUserId,
    reviewNote: report.reviewNote,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
    ...(report.book
      ? {
          book: {
            id: report.book.id,
            title: report.book.title,
            authors: report.book.authors,
            isbn10: report.book.isbn10,
            isbn13: report.book.isbn13,
            providerVolumeId: report.book.providerVolumeId,
            providerCoverImageUrl: report.book.coverImageUrl,
            coverOverrideUrl: report.book.coverOverrideUrl,
            coverImageUrl: effectiveCoverImageUrl(
              report.book.coverImageUrl,
              report.book.coverOverrideUrl,
            ),
            categories: report.book.categories,
          },
        }
      : {}),
  };
}

export function toCoverOverrideResponse(book: Parameters<
  typeof toStoredBookResponse
>[0]): CoverOverrideResponse {
  return { book: toStoredBookResponse(book) };
}
