import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BookCard } from '@/components/book-card';
import type { ProviderBook } from '@/lib/types';

afterEach(() => {
  cleanup();
});

vi.mock('@/hooks/use-library', () => ({
  useSaveProviderBookToLibrary: () => ({
    isPending: false,
    mutate: vi.fn(),
  }),
}));

vi.mock('@/components/report-cover-issue-dialog', () => ({
  ReportCoverIssueDialog: () => null,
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

  it('omits publication dates from discovery cards', () => {
    render(<BookCard book={sampleBook} />);
    expect(screen.queryByText('1969')).toBeNull();
  });

  it('keeps Save to Libris visible and report action available', () => {
    const { container } = render(<BookCard book={sampleBook} />);
    expect(
      screen.getAllByRole('button', { name: 'Save to Libris' }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('button', { name: 'Report cover issue' }).length,
    ).toBeGreaterThan(0);
    expect(container.querySelector('article')?.className).toContain('h-full');
    expect(container.querySelector('article')?.className).toContain('flex-col');
  });

  it('anchors actions with mt-auto for row button alignment', () => {
    const { container } = render(<BookCard book={sampleBook} />);
    expect(container.querySelector('.mt-auto')).toBeTruthy();
  });
});
