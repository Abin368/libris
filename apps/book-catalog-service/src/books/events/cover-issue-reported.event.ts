import type { CoverIssueType } from '../../generated/prisma/client.js';
import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';

export const COVER_ISSUE_REPORTED_EVENT_TYPE = 'CoverIssueReported.v1' as const;
export const COVER_ISSUE_REPORTED_EVENT_VERSION = 1 as const;
export const BOOK_CATALOG_SERVICE_PRODUCER = 'book-catalog-service' as const;
export const COVER_ISSUE_REPORT_AGGREGATE_TYPE = 'CoverIssueReport' as const;

export type CoverIssueReportedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof COVER_ISSUE_REPORTED_EVENT_TYPE;
  readonly eventVersion: typeof COVER_ISSUE_REPORTED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof BOOK_CATALOG_SERVICE_PRODUCER;
  readonly aggregateType: typeof COVER_ISSUE_REPORT_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly bookId: string;
  readonly reportId: string;
  readonly issueType: CoverIssueType;
  readonly bookTitle: string | null;
};

export interface CoverIssueReportedEventInput {
  readonly userId: string;
  readonly bookId: string;
  readonly reportId: string;
  readonly issueType: CoverIssueType;
  readonly bookTitle: string | null;
}

export interface BuildCoverIssueReportedPayloadInput
  extends CoverIssueReportedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildCoverIssueReportedPayload(
  input: BuildCoverIssueReportedPayloadInput,
): CoverIssueReportedV1Payload {
  return {
    eventId: input.eventId,
    eventType: COVER_ISSUE_REPORTED_EVENT_TYPE,
    eventVersion: COVER_ISSUE_REPORTED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: BOOK_CATALOG_SERVICE_PRODUCER,
    aggregateType: COVER_ISSUE_REPORT_AGGREGATE_TYPE,
    aggregateId: input.reportId,
    userId: input.userId,
    bookId: input.bookId,
    reportId: input.reportId,
    issueType: input.issueType,
    bookTitle: input.bookTitle,
  };
}

export function toCoverIssueReportedOutboxEvent(
  input: CoverIssueReportedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: COVER_ISSUE_REPORT_AGGREGATE_TYPE,
    aggregateId: input.reportId,
    eventType: COVER_ISSUE_REPORTED_EVENT_TYPE,
    eventVersion: COVER_ISSUE_REPORTED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildCoverIssueReportedPayload({ ...input, eventId, occurredAt }),
  };
}