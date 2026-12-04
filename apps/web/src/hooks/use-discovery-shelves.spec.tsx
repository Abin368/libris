import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DiscoveryInteractionProvider } from '@/hooks/use-discovery-interaction';
import { useDiscoveryShelves } from '@/hooks/use-discovery-shelves';
import { DISCOVERY_SESSION_STORAGE_KEY } from '@/lib/discovery-session';

const discoveryMock = vi.fn();
/** Short stand-in for the production 2-minute interval (mocked below). */
const ROTATION_MS = 80;

vi.mock('@/lib/api-client', () => ({
  api: {
    discovery: (...args: unknown[]) => discoveryMock(...args),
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
    DISCOVERY_ROTATION_INTERVAL_MS: 80,
  };
});

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <DiscoveryInteractionProvider>{children}</DiscoveryInteractionProvider>
      </QueryClientProvider>
    );
  };
}

const sampleResponse = {
  sections: [
    {
      id: 'latest-releases',
      title: 'Latest Releases',
      status: 'ok' as const,
      books: [
        {
          providerVolumeId: 'vol-1',
          title: 'Book One',
          authors: ['Author'],
          description: null,
          publisher: null,
          publishedDate: '2025-01-01',
          pageCount: null,
          categories: ['Fiction'],
          language: 'en',
          coverImageUrl: 'https://example.com/c.jpg',
          isbn10: null,
          isbn13: null,
        },
      ],
    },
  ],
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('useDiscoveryShelves', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    discoveryMock.mockReset();
    discoveryMock.mockResolvedValue(sampleResponse);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests discovery with the session seed and rotation', async () => {
    const { result } = renderHook(() => useDiscoveryShelves('fantasy'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.data).toBeTruthy());
    expect(discoveryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        genres: 'fantasy',
        sessionSeed: expect.any(String),
        rotation: 0,
        excludeVolumeIds: expect.any(Array),
      }),
    );
  });

  it('bumps rotation after the configured interval when idle', async () => {
    const { result, unmount } = renderHook(() => useDiscoveryShelves(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.data).toBeTruthy());
    expect(result.current.session.rotation).toBe(0);
    const initialCalls = discoveryMock.mock.calls.length;

    await act(async () => {
      await sleep(ROTATION_MS + 30);
    });

    await waitFor(() =>
      expect(result.current.session.rotation).toBeGreaterThanOrEqual(1),
    );
    await waitFor(() =>
      expect(discoveryMock.mock.calls.length).toBeGreaterThan(initialCalls),
    );
    expect(
      JSON.parse(window.sessionStorage.getItem(DISCOVERY_SESSION_STORAGE_KEY)!)
        .rotation,
    ).toBeGreaterThanOrEqual(1);
    unmount();
  });

  it('defers rotation while the user is interacting, then applies it', async () => {
    const { result, unmount } = renderHook(() => useDiscoveryShelves(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.data).toBeTruthy());
    expect(result.current.session.rotation).toBe(0);

    // Keep interaction alive across the first rotation tick.
    window.dispatchEvent(new Event('scroll'));
    const hold = window.setInterval(() => {
      window.dispatchEvent(new Event('scroll'));
    }, 20);

    await act(async () => {
      await sleep(ROTATION_MS + 40);
    });
    expect(result.current.session.rotation).toBe(0);

    window.clearInterval(hold);

    await act(async () => {
      await sleep(600);
    });

    await waitFor(() =>
      expect(result.current.session.rotation).toBeGreaterThanOrEqual(1),
    );
    unmount();
  });
});
