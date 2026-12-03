import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BookSection } from '@/components/book-section';
import type { DiscoverySection } from '@/lib/types';

vi.mock('@/components/book-card', () => ({
  BookCard: ({ book }: { book: { title: string } }) => (
    <div data-testid="book-card">{book.title}</div>
  ),
}));

const section: DiscoverySection = {
  id: 'fiction',
  title: 'Fiction',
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
      categories: ['Fiction'],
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
      categories: ['Fiction'],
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
});
