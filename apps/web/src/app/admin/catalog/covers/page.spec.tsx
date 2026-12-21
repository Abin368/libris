import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AdminCatalogCoversPage from '@/app/admin/catalog/covers/page';
import type { CoverIssueReport } from '@/lib/cover-reports';
import { ApiError } from '@/lib/api-client';
import { libraryKeys } from '@/hooks/use-library';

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

vi.mock('next/image', () => ({
  default: (props: { alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={props.alt} />
  ),
}));

function report(
  partial: Partial<CoverIssueReport> & { id: string; title: string },
): CoverIssueReport {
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

function renderPage(queryClient?: QueryClient) {
  const client =
    queryClient ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { ...render(<AdminCatalogCoversPage />, { wrapper }), queryClient: client };
}

describe('AdminCatalogCoversPage', () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState({}, '', '/admin/catalog/covers');
  });

  beforeEach(() => {
    authState.role = 'ADMIN';
    authState.accessToken = 'admin-token';
    apiMocks.listAdminCoverReports.mockReset();
    apiMocks.reviewCoverReport.mockReset();
    apiMocks.setCoverOverride.mockReset();
    Element.prototype.scrollIntoView = vi.fn();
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

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Dune' })).toBeTruthy();
    });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Pride and Prejudice' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Oliver Twist' }),
    ).toBeTruthy();
    expect(screen.queryByText('Loading reports…')).toBeNull();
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

  it('does not fetch reports for non-admin users', () => {
    authState.role = 'USER';
    renderPage();

    expect(apiMocks.listAdminCoverReports).not.toHaveBeenCalled();
  });

  it('highlights a deep-linked report on the first page', async () => {
    window.history.replaceState({}, '', '/admin/catalog/covers?reportId=r1');
    apiMocks.listAdminCoverReports.mockResolvedValue({
      items: [
        report({ id: 'r1', title: 'Dune' }),
        report({ id: 'r2', title: 'Pride and Prejudice' }),
      ],
      total: 2,
      limit: 30,
      offset: 0,
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Dune' })).toBeTruthy();
    });
    const card = document.getElementById('cover-report-r1');
    expect(card?.className).toContain('ring-accent');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it('pages to a deep-linked report beyond the first page', async () => {
    window.history.replaceState({}, '', '/admin/catalog/covers?reportId=r31');
    const page1 = Array.from({ length: 30 }, (_, index) =>
      report({ id: `r${index + 1}`, title: `Book ${index + 1}` }),
    );
    const page2 = [report({ id: 'r31', title: 'Deep Linked Book' })];

    apiMocks.listAdminCoverReports.mockImplementation(
      async (params: { offset?: number; limit?: number } = {}) => {
        if ((params.offset ?? 0) === 0) {
          return { items: page1, total: 31, limit: 30, offset: 0 };
        }
        return { items: page2, total: 31, limit: 30, offset: 30 };
      },
    );

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: 'Deep Linked Book' }),
      ).toBeTruthy();
    });
    expect(apiMocks.listAdminCoverReports).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 30, limit: 30 }),
    );
    expect(document.getElementById('cover-report-r31')?.className).toContain(
      'ring-accent',
    );
  });

  it('shows a missing-state message for an invalid deep-linked report id', async () => {
    window.history.replaceState(
      {},
      '',
      '/admin/catalog/covers?reportId=missing-report',
    );
    apiMocks.listAdminCoverReports.mockResolvedValue({
      items: [report({ id: 'r1', title: 'Dune' })],
      total: 1,
      limit: 30,
      offset: 0,
    });

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/The linked cover report was not found/i),
      ).toBeTruthy();
    });
  });

  it('invalidates library queries after a cover override change', async () => {
    apiMocks.listAdminCoverReports.mockResolvedValue({
      items: [
        report({
          id: 'r1',
          title: 'Dune',
          suggestedImageUrl: 'https://cdn.example.com/new-cover.jpg',
        }),
      ],
      total: 1,
      limit: 30,
      offset: 0,
    });
    apiMocks.setCoverOverride.mockResolvedValue({
      book: report({ id: 'r1', title: 'Dune' }).book,
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    renderPage(queryClient);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Dune' })).toBeTruthy();
    });

    screen.getByRole('button', { name: /Set override/i }).click();

    await waitFor(() => {
      expect(apiMocks.setCoverOverride).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: libraryKeys.all,
      });
    });
  });
});
