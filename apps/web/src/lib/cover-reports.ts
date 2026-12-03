export const COVER_ISSUE_TYPES = [
  'MISSING',
  'INCORRECT',
  'WRONG_EDITION',
  'OTHER',
] as const;

export type CoverIssueType = (typeof COVER_ISSUE_TYPES)[number];

export const COVER_ISSUE_TYPE_LABELS: Record<CoverIssueType, string> = {
  MISSING: 'Missing cover',
  INCORRECT: 'Incorrect cover',
  WRONG_EDITION: 'Wrong edition / mismatched cover',
  OTHER: 'Other cover issue',
};

export const COVER_ISSUE_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
] as const;

export type CoverIssueStatus = (typeof COVER_ISSUE_STATUSES)[number];

export interface CoverIssueReport {
  id: string;
  bookId: string;
  reporterUserId: string;
  issueType: CoverIssueType;
  status: CoverIssueStatus;
  description: string | null;
  suggestedImageUrl: string | null;
  reviewedAt: string | null;
  reviewedByUserId: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  book?: CoverReportBookSummary;
}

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

export interface CreateCoverIssueReportInput {
  bookId?: string;
  providerVolumeId?: string;
  issueType: CoverIssueType;
  description?: string;
  suggestedImageUrl?: string;
}

export interface ListCoverReportsParams {
  status?: CoverIssueStatus;
  issueType?: CoverIssueType;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface CoverReportsListResponse {
  items: CoverIssueReport[];
  total: number;
  limit: number;
  offset: number;
}

export interface ReviewCoverReportInput {
  decision: 'APPROVE' | 'REJECT';
  coverOverrideUrl?: string | null;
  reviewNote?: string;
}

export interface SetCoverOverrideInput {
  coverOverrideUrl: string | null;
}
