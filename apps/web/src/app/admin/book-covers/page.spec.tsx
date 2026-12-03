import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AdminBookCoversPage from '@/app/admin/book-covers/page';
import type { CoverIssueReport } from '@/lib/cover-reports';
import { ApiError } from '@/lib/api-client';

const apiMocks = vi.hoisted(() => ({
  listAdminCoverReports: vi.fn(),
  reviewCoverReport: vi.fn(),
  setCoverOverride: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  role: 'ADMIN' as 'ADMIN' | 'USER' | null,
  accessToken: 'admin-token' as string | null,
}));

vi.mock('@/lib/api-client', async () => {
  class ApiErrorMock extends Error {
    readonly status: number;
    readonly body: unknown;
    constructor(status: number, message: string, body: unknown = null) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.body = body;
    }
  }
  return {
    ApiError: ApiErrorMock,
    api: {
      listAdminCoverReports: apiMocks.listAdminCoverReports,
      reviewCoverReport: apiMocks.reviewCoverReport,
      setCoverOverride: apiMocks.setCoverOverride,
    },
  };
});

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (
    selector: (state: {
      role: 'ADMIN' | 'USER' | null;
      accessToken: string | null;
    }) => unknown,
  ) => selector(authState),
}));

vi.mock('@/components/site-header', () => ({
  SiteHeader: ({ greeting }: { greeting: string }) => <div>{greeting}</div>,
}));

vi.mock('next/image', () => ({
  default: (props: { alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={props.alt} />
  ),
}));

function report(partial: Partial<CoverIssueReport> & { id: string; title: string }): CoverIssueReport {
  return {
    id: partial.id,
    bookId: partial.bookId ?? `book-${partial.id}`,
    reporterUserId: partial.reporterUserId ?? 'reporter-1',
    issueType: partial.issueType ?? 'MISSING',
    status: partial.status ?? 'PENDING',
    description: partial.description ?? null,
    suggestedImageUrl: partial.suggestedImageUrl ?? null,
    reviewedAt: partial.reviewedAt ?? null,
    reviewedByUserId: partial.reviewedByUserId ?? null,
    reviewNote: partial.reviewNote ?? null,
    createdAt: partial.createdAt ?? '2026-12-03T10:00:00.000Z',
    updatedAt: partial.updatedAt ?? '2026-12-03T10:00:00.000Z',
    book: {
      id: partial.bookId ?? `book-${partial.id}`,
      title: partial.title,
      authors: ['Test Author'],
      isbn10: null,
      isbn13: null,
      providerVolumeId: `vol-${partial.id}`,
      providerCoverImageUrl: null,
      coverOverrideUrl: null,
      coverImageUrl: null,
      categories: ['Fiction'],
    },
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return render(<AdminBookCoversPage />, { wrapper });
}

describe('AdminBookCoversPage', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    authState.role = 'ADMIN';
    authState.accessToken = 'admin-token';
    apiMocks.listAdminCoverReports.mockReset();
    apiMocks.reviewCoverReport.mockReset();
    apiMocks.setCoverOverride.mockReset();
  });

  it('ends loading and renders three pending reports', async () => {
    apiMocks.listAdminCoverReports.mockResolvedValue({
      items: [
        report({ id: 'r1', title: 'Dune' }),
        report({ id: 'r2', title: 'Pride and Prejudice' }),
        report({ id: 'r3', title: 'Oliver Twist' }),
      ],
      total: 3,
      limit: 30,
      offset: 0,
    });

    renderPage();

    expect(screen.getByText('Loading reports…')).toBeTruthy();

    await waitFor(() => {
      expect(screen.queryByText('Loading reports…')).toBeNull();
    });

    expect(
      screen.getByRole('heading', { level: 2, name: 'Dune' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Pride and Prejudice' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Oliver Twist' }),
    ).toBeTruthy();
    expect(apiMocks.listAdminCoverReports).toHaveBeenCalled();
  });

  it('shows an empty state when there are no reports', async () => {
    apiMocks.listAdminCoverReports.mockResolvedValue({
      items: [],
      total: 0,
      limit: 30,
      offset: 0,
    });

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText('No cover reports match these filters.'),
      ).toBeTruthy();
    });
    expect(screen.queryByText('Loading reports…')).toBeNull();
  });

  it('shows an error state when the API fails', async () => {
    apiMocks.listAdminCoverReports.mockRejectedValue(
      new ApiError(500, 'Upstream catalog unavailable', null),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Upstream catalog unavailable')).toBeTruthy();
    });
    expect(screen.queryByText('Loading reports…')).toBeNull();
  });

  it('blocks non-admin users without fetching reports', () => {
    authState.role = 'USER';
    renderPage();

    expect(
      screen.getByText(/do not have permission to manage book covers/i),
    ).toBeTruthy();
    expect(apiMocks.listAdminCoverReports).not.toHaveBeenCalled();
  });
});
