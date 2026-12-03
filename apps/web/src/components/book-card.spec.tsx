import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BookCard } from '@/components/book-card';
import type { ProviderBook } from '@/lib/types';

vi.mock('@/hooks/use-library', () => ({
  useSaveProviderBookToLibrary: () => ({
    isPending: false,
    mutate: vi.fn(),
  }),
}));

vi.mock('next/image', () => ({
  default: (props: { alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={props.alt} />
  ),
}));

const sampleBook: ProviderBook = {
  providerVolumeId: 'vol-abc',
  title: 'The Left Hand of Darkness',
  authors: ['Ursula K. Le Guin'],
  description: null,
  publisher: null,
  publishedDate: '1969',
  pageCount: 300,
  categories: ['Science Fiction'],
  language: 'en',
  coverImageUrl: null,
  isbn10: null,
  isbn13: null,
};

describe('BookCard', () => {
  it('renders optional explanation text', () => {
    render(
      <BookCard
        book={sampleBook}
        explanation="Because you rated similar science fiction highly"
      />,
    );
    expect(
      screen.getByText('Because you rated similar science fiction highly'),
    ).toBeTruthy();
  });
});