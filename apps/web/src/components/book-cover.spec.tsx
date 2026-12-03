import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BookCover } from '@/components/book-cover';

afterEach(() => {
  cleanup();
});

vi.mock('next/image', () => ({
  default: ({
    alt,
    onError,
  }: {
    alt: string;
    onError?: () => void;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} data-testid="cover-image" onError={onError} />
  ),
}));

describe('BookCover', () => {
  it('renders a valid provider image', () => {
    render(
      <BookCover
        title="Dune"
        authors={['Frank Herbert']}
        coverImageUrl="https://books.google.com/cover.jpg"
      />,
    );
    expect(screen.getByTestId('cover-image')).toBeTruthy();
    expect(screen.queryByText('Libris')).toBeNull();
  });

  it('shows designed fallback when URL is missing', () => {
    render(
      <BookCover title="No Cover Book" authors={['Ada Lovelace']} />,
    );
    expect(screen.getByText('Libris')).toBeTruthy();
    expect(screen.getByText('No Cover Book')).toBeTruthy();
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    expect(screen.queryByText('Image not available')).toBeNull();
    expect(screen.queryByText('No cover')).toBeNull();
  });

  it('falls back when the image fails to load', () => {
    const { container } = render(
      <BookCover
        title="Broken Cover"
        authors={['Author']}
        coverImageUrl="https://example.com/broken.jpg"
      />,
    );
    fireEvent.error(within(container).getByTestId('cover-image'));
    expect(within(container).getByText('Libris')).toBeTruthy();
    expect(within(container).getByText('Broken Cover')).toBeTruthy();
  });

  it('clamps long titles in the fallback', () => {
    const longTitle =
      'An Extremely Long Title That Should Still Remain Readable Inside The Designed Fallback Cover Surface Without Breaking Layout';
    const { container } = render(
      <BookCover title={longTitle} authors={['Someone']} />,
    );
    expect(container.querySelector('.line-clamp-4')?.textContent).toBe(
      longTitle,
    );
  });

  it('renders fallback without author when authors are missing', () => {
    render(<BookCover title="Anonymous Work" authors={[]} />);
    expect(screen.getByText('Anonymous Work')).toBeTruthy();
    expect(screen.queryByText('Unknown author')).toBeNull();
  });
});
