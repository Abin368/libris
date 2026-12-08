import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BookCard } from '@/components/book-card';
import type { ProviderBook } from '@/lib/types';

const mutate = vi.fn();
const volumeSet = new Set<string>();

afterEach(() => {
  cleanup();
});

vi.mock('@/hooks/use-library', () => ({
  useSaveProviderBookToLibrary: () => ({
    isPending: false,
    mutate,
  }),
  useLibraryProviderVolumeIdSet: () => ({
    data: volumeSet,
    isLoading: false,
  }),
}));

const openReport = vi.fn();

vi.mock('@/components/report-cover-issue-dialog', () => ({
  ReportCoverIssueDialog: ({
    open,
  }: {
    open: boolean;
  }) => (open ? <div data-testid="report-dialog">Report dialog open</div> : null),
}));

vi.mock('next/image', () => ({
  default: (props: { alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={props.alt} />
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
  beforeEach(() => {
    mutate.mockReset();
    volumeSet.clear();
    openReport.mockReset();
  });

  it('uses the shared hover-ready cover shell without hiding save actions', () => {
    const { container } = render(<BookCard book={sampleBook} />);
    expect(container.querySelector('.book-card-cover')).toBeTruthy();
    expect(container.querySelector('.book-card-cover-media')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Add to library' }),
    ).toBeTruthy();
  });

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

  it('omits publication dates from discovery cards by default', () => {
    render(<BookCard book={sampleBook} />);
    expect(screen.queryByText('1969')).toBeNull();
  });

  it('shows a reliable publication date for Latest Releases when requested', () => {
    render(
      <BookCard
        book={{ ...sampleBook, publishedDate: '2025-06-18' }}
        showPublishedDate
      />,
    );
    expect(screen.getByText('2025-06')).toBeTruthy();
  });

  it('never invents a publication date when provider data is unusable', () => {
    render(
      <BookCard
        book={{ ...sampleBook, publishedDate: 'soon' }}
        showPublishedDate
      />,
    );
    expect(screen.queryByText('soon')).toBeNull();
  });

  it('shows compact add-to-library icon for unsaved books', () => {
    render(<BookCard book={sampleBook} />);
    expect(
      screen.getByRole('button', { name: 'Add to library' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save to Libris' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Report cover issue' }),
    ).toBeNull();
  });

  it('saves the book when the add icon is clicked', async () => {
    const user = userEvent.setup();
    mutate.mockImplementation((_id: string, options?: { onSuccess?: (result: { alreadyInLibrary: boolean }) => void }) => {
      options?.onSuccess?.({ alreadyInLibrary: false });
    });

    render(<BookCard book={sampleBook} />);
    await user.click(screen.getByRole('button', { name: 'Add to library' }));

    expect(mutate).toHaveBeenCalledWith(
      'vol-abc',
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'In your library' }),
      ).toBeTruthy(),
    );
  });

  it('shows checked state for books already in the library and skips duplicate saves', async () => {
    const user = userEvent.setup();
    volumeSet.add('vol-abc');

    render(<BookCard book={sampleBook} />);
    const saved = screen.getByRole('button', { name: 'In your library' });
    expect(saved.getAttribute('aria-pressed')).toBe('true');

    await user.click(saved);
    expect(mutate).not.toHaveBeenCalled();
  });

  it('exposes Report incorrect cover inside the overflow menu and opens the report flow', async () => {
    const user = userEvent.setup();
    render(<BookCard book={sampleBook} />);

    expect(screen.queryByTestId('report-dialog')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Report cover issue' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Report incorrect cover' }),
    ).toBeNull();
    await user.click(
      screen.getByRole('button', {
        name: 'More actions for The Left Hand of Darkness',
      }),
    );
    await user.click(
      screen.getByRole('menuitem', { name: 'Report incorrect cover' }),
    );
    expect(screen.getByTestId('report-dialog')).toBeTruthy();
  });

  it('hides report overflow when reporting is disabled', () => {
    render(<BookCard book={sampleBook} showReportCover={false} />);
    expect(
      screen.queryByRole('button', {
        name: 'More actions for The Left Hand of Darkness',
      }),
    ).toBeNull();
    expect(screen.getByRole('button', { name: 'Add to library' })).toBeTruthy();
  });

  it('anchors residual content with mt-auto for equal card heights', () => {
    const { container } = render(<BookCard book={sampleBook} />);
    expect(container.querySelector('article')?.className).toContain('h-full');
    expect(container.querySelector('.mt-auto')).toBeTruthy();
  });

  it('restores prior state and shows an error when save fails', async () => {
    const user = userEvent.setup();
    mutate.mockImplementation(
      (
        _id: string,
        options?: { onError?: (error: Error) => void },
      ) => {
        options?.onError?.(new Error('Could not save this book'));
      },
    );

    render(<BookCard book={sampleBook} />);
    await user.click(screen.getByRole('button', { name: 'Add to library' }));

    await waitFor(() =>
      expect(screen.getByText('Could not save this book')).toBeTruthy(),
    );
    expect(
      screen.getByRole('button', { name: 'Add to library' }),
    ).toBeTruthy();
  });
});
