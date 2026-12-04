import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DiscoverCategoryPage from '@/app/discover/[category]/page';
import type { ProviderBook } from '@/lib/types';

const searchMock = vi.fn();

vi.mock('next/navigation', () => ({
  useParams: () => ({ category: 'mystery' }),
  useRouter: () => ({
    back: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/components/site-header', () => ({
  SiteHeader: () => <header>Header</header>,
}));

vi.mock('@/components/book-card', () => ({
  BookCard: ({ book }: { book: { title: string; providerVolumeId: string } }) => (
    <div data-testid="book-card">{book.title}</div>
  ),
}));

vi.mock('@/lib/api-client', () => ({
  api: {
    search: (...args: unknown[]) => searchMock(...args),
  },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 500) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'token' }),
}));

vi.mock('@/lib/discovery-session', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/discovery-session')>(
      '@/lib/discovery-session',
    );
  return {
    ...actual,
    getOrCreateDiscoverySession: () => ({ seed: 'test-seed', rotation: 0 }),
    discoverySessionStartOffset: () => 0,
  };
});

function book(id: string): ProviderBook {
  return {
    providerVolumeId: id,
    title: `Title ${id}`,
    authors: ['Author'],
    description: null,
    publisher: null,
    publishedDate: null,
    pageCount: null,
    categories: ['Mystery'],
    language: 'en',
    coverImageUrl: null,
    isbn10: null,
    isbn13: null,
  };
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<DiscoverCategoryPage />, { wrapper });
}

afterEach(() => {
  cleanup();
});

describe('DiscoverCategoryPage', () => {
  beforeEach(() => {
    searchMock.mockReset();
  });

  it('loads 12 books and appends more without duplicates', async () => {
    const user = userEvent.setup();
    searchMock
      .mockResolvedValueOnce({
        totalItems: 24,
        books: Array.from({ length: 12 }, (_, index) => book(`a${index}`)),
      })
      .mockResolvedValueOnce({
        totalItems: 24,
        books: [
          book('a11'),
          ...Array.from({ length: 11 }, (_, index) => book(`b${index}`)),
        ],
      });

    renderPage();

    await waitFor(() =>
      expect(screen.getAllByTestId('book-card')).toHaveLength(12),
    );
    expect(screen.getByRole('heading', { name: 'Mystery and Thriller' })).toBeTruthy();

    await user.click(
      screen.getByRole('button', { name: 'Fetch More Books' }),
    );

    await waitFor(() =>
      expect(screen.getAllByTestId('book-card')).toHaveLength(23),
    );
    expect(searchMock).toHaveBeenNthCalledWith(1, 'mystery', 0, 12, {
      orderBy: 'newest',
    });
    expect(searchMock).toHaveBeenNthCalledWith(2, 'mystery', 12, 12, {
      orderBy: 'newest',
    });
  });

  it('shows empty state when the provider returns no books', async () => {
    searchMock.mockResolvedValueOnce({ totalItems: 0, books: [] });
    renderPage();

    await waitFor(() =>
      expect(
        screen.getByText(/No books are available in Mystery and Thriller/i),
      ).toBeTruthy(),
    );
    expect(
      screen.queryByRole('button', { name: 'Fetch More Books' }),
    ).toBeNull();
  });

  it('allows retry after a fetch error', async () => {
    const user = userEvent.setup();
    searchMock.mockRejectedValueOnce(new Error('boom'));

    renderPage();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy(),
    );

    searchMock.mockResolvedValueOnce({
      totalItems: 1,
      books: [book('retry-1')],
    });
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() =>
      expect(screen.getByTestId('book-card')).toBeTruthy(),
    );
  });
});
