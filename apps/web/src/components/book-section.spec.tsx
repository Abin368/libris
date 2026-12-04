import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BookSection } from '@/components/book-section';
import type { DiscoverySection } from '@/lib/types';

afterEach(() => {
  cleanup();
});

vi.mock('@/components/book-card', () => ({
  BookCard: ({ book }: { book: { title: string } }) => (
    <div data-testid="book-card">{book.title}</div>
  ),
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

const section: DiscoverySection = {
  id: 'mystery-thriller',
  title: 'Mystery and Thriller',
  status: 'ok',
  books: [
    {
      providerVolumeId: 'a',
      title: 'Book A',
      authors: ['Author A'],
      description: null,
      publisher: null,
      publishedDate: '2001',
      pageCount: null,
      categories: ['Mystery'],
      language: 'en',
      coverImageUrl: null,
      isbn10: null,
      isbn13: null,
    },
    {
      providerVolumeId: 'b',
      title: 'Book B',
      authors: ['Author B'],
      description: null,
      publisher: null,
      publishedDate: '2002',
      pageCount: null,
      categories: ['Thriller'],
      language: 'en',
      coverImageUrl: 'https://books.google.com/b.jpg',
      isbn10: null,
      isbn13: null,
    },
  ],
};

describe('BookSection', () => {
  it('renders a responsive discovery grid without horizontal shelf overflow', () => {
    const { container } = render(<BookSection section={section} />);
    const grid = container.querySelector('.book-discovery-grid');
    expect(grid).toBeTruthy();
    expect(grid?.className).not.toContain('overflow-x-auto');
    expect(screen.getAllByTestId('book-card')).toHaveLength(2);
  });

  it('links View more to the category discovery route', () => {
    render(<BookSection section={section} />);
    const link = screen.getAllByRole('link', { name: 'View more' })[0];
    expect(link?.getAttribute('href')).toBe('/discover/mystery');
  });

  it('links Latest Releases and Popular Books to their category routes', () => {
    const { rerender } = render(
      <BookSection
        section={{
          id: 'latest-releases',
          title: 'Latest Releases',
          status: 'ok',
          books: section.books,
        }}
      />,
    );
    expect(
      screen.getAllByRole('link', { name: 'View more' })[0]?.getAttribute(
        'href',
      ),
    ).toBe('/discover/latest-releases');

    rerender(
      <BookSection
        section={{
          id: 'popular-books',
          title: 'Popular Books',
          status: 'ok',
          books: section.books,
        }}
      />,
    );
    expect(
      screen.getAllByRole('link', { name: 'View more' })[0]?.getAttribute(
        'href',
      ),
    ).toBe('/discover/popular');
  });
});
