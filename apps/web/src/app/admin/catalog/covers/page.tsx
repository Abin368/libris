'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { BookCover } from '@/components/book-cover';
import { api, ApiError } from '@/lib/api-client';
import {
  COVER_ISSUE_STATUSES,
  COVER_ISSUE_TYPE_LABELS,
  COVER_ISSUE_TYPES,
  type CoverIssueReport,
  type CoverIssueStatus,
  type CoverIssueType,
} from '@/lib/cover-reports';
import { libraryKeys } from '@/hooks/use-library';
import { useAuthStore } from '@/stores/auth-store';

const COVER_REPORT_PAGE_SIZE = 30;

function readFocusReportId(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return new URLSearchParams(window.location.search).get('reportId');
}

async function findCoverReportPageOffset(
  reportId: string,
): Promise<{ offset: number; found: boolean }> {
  let offset = 0;
  for (;;) {
    const page = await api.listAdminCoverReports({
      limit: COVER_REPORT_PAGE_SIZE,
      offset,
    });
    if (page.items.some((item) => item.id === reportId)) {
      return { offset, found: true };
    }
    if (page.items.length === 0 || offset + page.items.length >= page.total) {
      return { offset: 0, found: false };
    }
    offset += COVER_REPORT_PAGE_SIZE;
  }
}

export default function AdminCatalogCoversPage() {
  const role = useAuthStore((state) => state.role);
  const accessToken = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  const [focusReportId, setFocusReportId] = useState<string | null>(null);
  const [listOffset, setListOffset] = useState(0);
  const [focusMissing, setFocusMissing] = useState(false);
  const [focusResolving, setFocusResolving] = useState(false);

  const [status, setStatus] = useState<CoverIssueStatus | 'ALL'>('PENDING');
  const [issueType, setIssueType] = useState<CoverIssueType | 'ALL'>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  useEffect(() => {
    const reportId = readFocusReportId();
    setFocusReportId(reportId);
    if (reportId) {
      setStatus('ALL');
    }
  }, []);

  useEffect(() => {
    if (!focusReportId || !accessToken || role !== 'ADMIN') {
      return;
    }

    let cancelled = false;
    setFocusResolving(true);
    setFocusMissing(false);

    void findCoverReportPageOffset(focusReportId)
      .then(({ offset, found }) => {
        if (cancelled) {
          return;
        }
        setListOffset(offset);
        setFocusMissing(!found);
      })
      .catch(() => {
        if (!cancelled) {
          setFocusMissing(true);
          setListOffset(0);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setFocusResolving(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, focusReportId, role]);

  const listParams = useMemo(
    () => ({
      status: status === 'ALL' ? undefined : status,
      issueType: issueType === 'ALL' ? undefined : issueType,
      q: appliedSearch.trim() || undefined,
      limit: COVER_REPORT_PAGE_SIZE,
      offset: listOffset,
    }),
    [appliedSearch, issueType, listOffset, status],
  );

  const reportsQuery = useQuery({
    queryKey: ['admin-cover-reports', listParams],
    queryFn: () => api.listAdminCoverReports(listParams),
    enabled:
      Boolean(accessToken) &&
      role === 'ADMIN' &&
      (!focusReportId || !focusResolving),
  });

  const reports = reportsQuery.data?.items ?? [];
  const showLoading = focusResolving || reportsQuery.isLoading;
  const showError = reportsQuery.isError;
  const showEmpty =
    !focusMissing && reportsQuery.isSuccess && reports.length === 0;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
          Catalog
        </p>
        <h1 className="font-display text-4xl text-ink">Book cover management</h1>
        <p className="max-w-2xl text-base text-secondary">
          Approve replacement covers for the shared catalog, or reject reports.
          Removing an override restores the provider cover.
        </p>
      </section>

      <section className="grid gap-3 rounded-2xl border border-border bg-elevated/60 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">Status</span>
          <select
            className="input-field"
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as CoverIssueStatus | 'ALL')
            }
          >
            <option value="ALL">All</option>
            {COVER_ISSUE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">Issue type</span>
          <select
            className="input-field"
            value={issueType}
            onChange={(event) =>
              setIssueType(event.target.value as CoverIssueType | 'ALL')
            }
          >
            <option value="ALL">All</option>
            {COVER_ISSUE_TYPES.map((value) => (
              <option key={value} value={value}>
                {COVER_ISSUE_TYPE_LABELS[value]}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1.5 sm:col-span-2">
          <span className="text-sm font-medium text-ink">
            Search title or ISBN
          </span>
          <div className="flex gap-2">
            <input
              className="input-field"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Title or ISBN"
            />
            <button
              type="button"
              className="btn-primary shrink-0"
              onClick={() => setAppliedSearch(searchInput.trim())}
            >
              Search
            </button>
          </div>
        </label>
      </section>

      {showLoading ? <p className="state-muted">Loading reports…</p> : null}

      {showError ? (
        <div className="state-panel-error">
          {reportsQuery.error instanceof ApiError
            ? reportsQuery.error.message
            : 'Failed to load cover reports'}
        </div>
      ) : null}

      {focusMissing ? (
        <p className="state-muted">
          The linked cover report was not found. It may have been deleted or you
          may not have access.
        </p>
      ) : null}

      {showEmpty ? (
        <p className="state-muted">No cover reports match these filters.</p>
      ) : null}

      <div className="space-y-6">
        {reports.map((report) => (
          <AdminCoverReportCard
            key={report.id}
            report={report}
            highlighted={focusReportId === report.id}
            onChanged={async () => {
              await queryClient.invalidateQueries({
                queryKey: ['admin-cover-reports'],
              });
              await queryClient.invalidateQueries({
                queryKey: ['cover-reports'],
              });
              await queryClient.invalidateQueries({ queryKey: ['discovery'] });
              await queryClient.invalidateQueries({ queryKey: ['search'] });
              await queryClient.invalidateQueries({
                queryKey: ['provider-book'],
              });
              await queryClient.invalidateQueries({
                queryKey: ['stored-book'],
              });
              await queryClient.invalidateQueries({
                queryKey: ['books', 'stored'],
              });
              await queryClient.invalidateQueries({
                queryKey: ['recommendations'],
              });
              await queryClient.invalidateQueries({
                queryKey: libraryKeys.all,
              });
            }}
          />
        ))}
      </div>
    </div>
  );
}

function AdminCoverReportCard({
  report,
  onChanged,
  highlighted = false,
}: {
  report: CoverIssueReport;
  onChanged: () => Promise<void>;
  highlighted?: boolean;
}) {
  const book = report.book;
  const [overrideUrl, setOverrideUrl] = useState(
    report.suggestedImageUrl ?? book?.coverOverrideUrl ?? '',
  );
  const [reviewNote, setReviewNote] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!highlighted) {
      return;
    }
    const node = document.getElementById(`cover-report-${report.id}`);
    node?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [highlighted, report.id]);

  const reviewMutation = useMutation({
    mutationFn: (decision: 'APPROVE' | 'REJECT') =>
      api.reviewCoverReport(report.id, {
        decision,
        coverOverrideUrl:
          decision === 'APPROVE'
            ? overrideUrl.trim()
              ? overrideUrl.trim()
              : undefined
            : undefined,
        reviewNote: reviewNote.trim() || undefined,
      }),
    onSuccess: async () => {
      setError(null);
      setMessage('Report updated.');
      await onChanged();
    },
    onError: (err: unknown) => {
      setMessage(null);
      setError(err instanceof ApiError ? err.message : 'Review failed');
    },
  });

  const overrideMutation = useMutation({
    mutationFn: (coverOverrideUrl: string | null) =>
      api.setCoverOverride(report.bookId, { coverOverrideUrl }),
    onSuccess: async () => {
      setError(null);
      setMessage(
        overrideUrl.trim()
          ? 'Cover override saved.'
          : 'Cover override removed; provider cover restored.',
      );
      await onChanged();
    },
    onError: (err: unknown) => {
      setMessage(null);
      setError(
        err instanceof ApiError ? err.message : 'Could not update override',
      );
    },
  });

  const busy = reviewMutation.isPending || overrideMutation.isPending;

  return (
    <article
      id={`cover-report-${report.id}`}
      className={`rounded-2xl border bg-surface p-4 sm:p-5 ${
        highlighted
          ? 'border-accent ring-2 ring-accent/40'
          : 'border-border'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl text-ink">
            {book?.title ?? 'Unknown book'}
          </h2>
          <p className="mt-1 text-sm text-secondary">
            {book?.authors?.length ? book.authors.join(', ') : 'Unknown author'}
          </p>
          <p className="mt-2 text-xs uppercase tracking-[0.18em] text-accent">
            {COVER_ISSUE_TYPE_LABELS[report.issueType]} · {report.status}
          </p>
        </div>
        <div className="text-sm text-muted">
          <p>Reporter: {report.reporterUserId}</p>
          <p>Reported: {new Date(report.createdAt).toLocaleString()}</p>
          {book?.isbn13 || book?.isbn10 ? (
            <p>ISBN: {book.isbn13 ?? book.isbn10}</p>
          ) : null}
        </div>
      </div>

      {report.description ? (
        <p className="mt-4 rounded-xl border border-border bg-elevated px-3 py-2 text-sm text-secondary">
          {report.description}
        </p>
      ) : null}

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <CoverPreview
          label="Current effective"
          title={book?.title ?? 'Book'}
          authors={book?.authors}
          coverImageUrl={book?.coverImageUrl}
          categories={book?.categories}
        />
        <CoverPreview
          label="Provider cover"
          title={book?.title ?? 'Book'}
          authors={book?.authors}
          coverImageUrl={book?.providerCoverImageUrl}
          categories={book?.categories}
        />
        <CoverPreview
          label="Suggested"
          title={book?.title ?? 'Book'}
          authors={book?.authors}
          coverImageUrl={report.suggestedImageUrl}
          categories={book?.categories}
        />
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_auto]">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">
            Replacement cover URL
          </span>
          <input
            className="input-field"
            value={overrideUrl}
            onChange={(event) => setOverrideUrl(event.target.value)}
            placeholder="https://…"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">Review note</span>
          <input
            className="input-field"
            value={reviewNote}
            onChange={(event) => setReviewNote(event.target.value)}
            placeholder="Optional note"
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary"
          disabled={busy || report.status !== 'PENDING'}
          onClick={() => reviewMutation.mutate('APPROVE')}
        >
          Approve
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy || report.status !== 'PENDING'}
          onClick={() => reviewMutation.mutate('REJECT')}
        >
          Reject
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy || !overrideUrl.trim()}
          onClick={() =>
            overrideMutation.mutate(overrideUrl.trim() || null)
          }
        >
          Set override
        </button>
        <button
          type="button"
          className="btn-ghost"
          disabled={busy || !book?.coverOverrideUrl}
          onClick={() => {
            setOverrideUrl('');
            overrideMutation.mutate(null);
          }}
        >
          Remove override
        </button>
      </div>

      {error ? <p className="mt-3 state-panel-error">{error}</p> : null}
      {message ? (
        <p className="mt-3 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-ink">
          {message}
        </p>
      ) : null}
    </article>
  );
}

function CoverPreview({
  label,
  title,
  authors,
  coverImageUrl,
  categories,
}: {
  label: string;
  title: string;
  authors?: string[];
  coverImageUrl?: string | null;
  categories?: string[];
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs uppercase tracking-[0.18em] text-muted">{label}</p>
      <div className="relative aspect-[2/3] max-w-[10rem] overflow-hidden rounded-md bg-elevated ring-1 ring-border">
        <BookCover
          title={title}
          authors={authors}
          coverImageUrl={coverImageUrl}
          categories={categories}
          sizes="160px"
        />
      </div>
      {coverImageUrl ? (
        <p className="break-all text-[11px] text-muted">{coverImageUrl}</p>
      ) : (
        <p className="text-[11px] text-muted">No URL</p>
      )}
    </div>
  );
}
