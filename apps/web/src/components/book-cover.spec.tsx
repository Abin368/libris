import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BookCover } from '@/components/book-cover';

afterEach(() => {
  cleanup();
});

vi.mock('next/image', () => ({
  default: ({
    alt,
    onError,
    onLoad,
    src,
  }: {
    alt: string;
    src: string;
    onError?: () => void;
    onLoad?: (event: { currentTarget: HTMLImageElement }) => void;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={alt}
      src={src}
      data-testid="cover-image"
      data-src={src}
      onError={onError}
      onLoad={(event) => onLoad?.(event)}
    />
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

  it('upgrades soft Google search thumbnails to zoom=2', () => {
    const zoom1 =
      'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api';
    render(
      <BookCover
        title="Sharper Cover"
        authors={['Author']}
        coverImageUrl={zoom1}
      />,
    );
    const image = screen.getByTestId('cover-image');
    expect(image.getAttribute('src')).toContain('zoom=2');
    expect(image.getAttribute('src')).not.toContain('zoom=1');
  });

  it('retries zoom=1 when Google returns a horizontal strip', async () => {
    const zoom3 =
      'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&zoom=3&source=gbs_api';
    const { container } = render(
      <BookCover
        title="Harry Potter and the Deathly Hallows"
        authors={['J. K. Rowling']}
        coverImageUrl={zoom3}
      />,
    );

    const image = within(container).getByTestId('cover-image');
    Object.defineProperty(image, 'naturalWidth', {
      configurable: true,
      value: 575,
    });
    Object.defineProperty(image, 'naturalHeight', {
      configurable: true,
      value: 92,
    });
    fireEvent.load(image);

    await waitFor(() => {
      const retried = within(container).getByTestId('cover-image');
      expect(retried.getAttribute('src')).toContain('zoom=1');
      expect(retried.getAttribute('src')).not.toContain('zoom=3');
    });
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
