import { act, cleanup, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BOOK_PAGE_LOADER_MESSAGES,
  BookPageLoader,
} from '@/components/book-page-loader';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BookPageLoader', () => {
  it('exposes a polite status region with the contextual message', () => {
    render(
      <BookPageLoader message="Opening your bookshelf..." size="full" />,
    );

    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByText('Opening your bookshelf...')).toBeTruthy();
  });

  it('marks the illustrated book as decorative for screen readers', () => {
    const { container } = render(<BookPageLoader />);
    const stage = container.querySelector('.book-page-loader__stage');
    expect(stage?.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders the cinematic closed-to-open book structure', () => {
    const { container } = render(<BookPageLoader />);

    expect(
      container.querySelector('.book-page-loader__cover--front'),
    ).toBeTruthy();
    expect(
      container.querySelector('.book-page-loader__cover--back'),
    ).toBeTruthy();
    expect(container.querySelector('.book-page-loader__crest')).toBeTruthy();
    expect(container.querySelector('.book-page-loader__light')).toBeTruthy();
    expect(
      container.querySelectorAll('.book-page-loader__page--turn'),
    ).toHaveLength(3);
    expect(
      container.querySelectorAll('.book-page-loader__particle'),
    ).toHaveLength(5);
  });

  it('applies compact sizing without changing the accessible message', () => {
    const { container } = render(
      <BookPageLoader
        message="Gathering your recommendations..."
        size="compact"
      />,
    );

    expect(
      container.querySelector('.book-page-loader--compact'),
    ).toBeTruthy();
    expect(
      screen.getByText('Gathering your recommendations...'),
    ).toBeTruthy();
  });

  it('publishes the signature contextual messages for reuse', () => {
    expect(BOOK_PAGE_LOADER_MESSAGES).toContain(
      'Turning to your next chapter...',
    );
    expect(BOOK_PAGE_LOADER_MESSAGES).toContain('Finding your next read...');
    expect(BOOK_PAGE_LOADER_MESSAGES).toContain(
      'Opening your bookshelf...',
    );
    expect(BOOK_PAGE_LOADER_MESSAGES).toContain(
      'Gathering your recommendations...',
    );
  });

  it('pauses the cinematic animation when scrolled out of view', async () => {
    let observerCallback:
      | ((entries: IntersectionObserverEntry[]) => void)
      | null = null;

    class MockIntersectionObserver {
      constructor(
        callback: (entries: IntersectionObserverEntry[]) => void,
      ) {
        observerCallback = callback;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = '';
      thresholds = [];
    }

    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);

    const { container } = render(<BookPageLoader />);
    expect(
      container.querySelector('.book-page-loader')?.getAttribute(
        'data-animating',
      ),
    ).toBe('true');

    expect(observerCallback).toBeTypeOf('function');

    await act(async () => {
      observerCallback?.([
        {
          isIntersecting: false,
          intersectionRatio: 0,
        } as IntersectionObserverEntry,
      ]);
    });

    expect(
      container.querySelector('.book-page-loader')?.getAttribute(
        'data-animating',
      ),
    ).toBe('false');
  });

  it('SSR and first paint share data-animating="false" for hydration', () => {
    const html = renderToString(
      <BookPageLoader message="Opening your bookshelf..." />,
    );
    expect(html).toContain('data-animating="false"');
    expect(html).toContain('Opening your bookshelf...');
    expect(html).toContain('book-page-loader__cover--front');
  });

  it('keeps reduced-motion styling hooks for a static open book', () => {
    const { container } = render(<BookPageLoader />);
    // Decorative stage remains; CSS media query forces the open illuminated state.
    expect(container.querySelector('.book-page-loader__glow')).toBeTruthy();
    expect(
      container.querySelector('.book-page-loader__cover--front'),
    ).toBeTruthy();
    expect(container.querySelector('.book-page-loader__page--left')).toBeTruthy();
  });
});
