import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ActivityDetailPage from '@/app/activity/[activityId]/page';
import { ApiError } from '@/lib/api-client';

const ACTIVITY_ID = '0192f5a0-0000-7000-8000-0000000000a1';

const apiMock = vi.hoisted(() => ({ getActivity: vi.fn() }));
const routeParams = vi.hoisted(() => ({
  current: { activityId: '' } as { activityId?: string },
}));

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  api: apiMock,
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { accessToken: string | null }) => unknown) =>
    selector({ accessToken: 'token' }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => routeParams.current,
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/components/site-header', () => ({
  SiteHeader: () => <header />,
}));

vi.mock('@/components/social/activity-card', () => ({
  ActivityCard: ({ item }: { item: { id: string } }) => (
    <article data-testid="activity-card">{item.id}</article>
  ),
}));

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ActivityDetailPage />
    </QueryClientProvider>,
  );
}

describe('ActivityDetailPage', () => {
  beforeEach(() => {
    apiMock.getActivity.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it.each([
    ['malformed percent-encoding', '%E0%A4%A'],
    ['a lone percent sign', '%'],
    ['a non-UUID id', 'not-an-id'],
    ['an empty id', ''],
  ])('shows the unavailable state for %s without crashing or fetching', (_label, raw) => {
    routeParams.current = { activityId: raw };

    renderPage();

    expect(screen.getByText(/This activity is not available/)).toBeTruthy();
    expect(apiMock.getActivity).not.toHaveBeenCalled();
  });

  it('loads a valid, percent-encoded activity id', async () => {
    routeParams.current = { activityId: encodeURIComponent(ACTIVITY_ID) };
    apiMock.getActivity.mockResolvedValue({ id: ACTIVITY_ID });

    renderPage();

    expect((await screen.findByTestId('activity-card')).textContent).toBe(
      ACTIVITY_ID,
    );
    expect(apiMock.getActivity).toHaveBeenCalledWith(ACTIVITY_ID);
  });

  it('shows the unavailable state when the server hides the activity', async () => {
    routeParams.current = { activityId: ACTIVITY_ID };
    apiMock.getActivity.mockRejectedValue(new ApiError(404, 'Not found', null));

    renderPage();

    await waitFor(() =>
      expect(screen.getByText(/This activity is not available/)).toBeTruthy(),
    );
    expect(screen.queryByTestId('activity-card')).toBeNull();
  });
});
