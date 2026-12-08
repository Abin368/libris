import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LibraryEntryCard } from '@/components/library-entry-card';
import type { LibraryEntry } from '@/lib/library';
import type { StoredBook } from '@/lib/types';

const updateStatus = vi.fn();
const updateProgress = vi.fn();
const removeEntry = vi.fn();

afterEach(() => {
  cleanup();
});

vi.mock('@/hooks/use-library', () => ({
  useUpdateLibraryStatus: () => ({
    isPending: false,
    mutateAsync: updateStatus,
  }),
  useUpdateLibraryProgress: () => ({
    isPending: false,
    mutateAsync: updateProgress,
  }),
  useRemoveLibraryEntry: () => ({
    isPending: false,
    mutateAsync: removeEntry,
  }),
}));

vi.mock('@/components/report-cover-issue-dialog', () => ({
  ReportCoverIssueDialog: ({
    open,
    bookTitle,
  }: {
    open: boolean;
    bookTitle: string;
  }) =>
    open ? <div data-testid="report-dialog">{bookTitle}</div> : null,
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

const book: StoredBook = {
  id: 'book-1',
  providerVolumeId: 'vol-1',
  provider: 'GOOGLE_BOOKS',
  title: 'Dune',
  authors: ['Frank Herbert'],
  description: null,
  publisher: null,
  publishedDate: '1965',
  pageCount: 412,
  categories: ['Science Fiction'],
  language: 'en',
  coverImageUrl: null,
  isbn10: null,
  isbn13: null,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

function entry(overrides: Partial<LibraryEntry> = {}): LibraryEntry {
  return {
    id: 'entry-1',
    bookId: 'book-1',
    status: 'WANT_TO_READ',
    currentPage: 0,
    totalPagesSnapshot: 412,
    startedAt: null,
    completedAt: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('LibraryEntryCard', () => {
  beforeEach(() => {
    updateStatus.mockReset();
    updateProgress.mockReset();
    removeEntry.mockReset();
    updateStatus.mockResolvedValue(undefined);
    updateProgress.mockResolvedValue(undefined);
    removeEntry.mockResolvedValue(undefined);
  });

  it('renders title, author, and start-reading for want-to-read books', async () => {
    const user = userEvent.setup();
    render(
      <LibraryEntryCard entry={entry()} book={book} bookLoading={false} />,
    );

    expect(screen.getAllByText('Dune').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Frank Herbert').length).toBeGreaterThan(0);
    expect(screen.queryByRole('progressbar')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Start reading' }));
    expect(updateStatus).toHaveBeenCalledWith({
      id: 'entry-1',
      status: 'CURRENTLY_READING',
    });
  });

  it('shows progress and update workflow for currently reading books', async () => {
    const user = userEvent.setup();
    render(
      <LibraryEntryCard
        entry={entry({
          status: 'CURRENTLY_READING',
          currentPage: 100,
          totalPagesSnapshot: 412,
        })}
        book={book}
        bookLoading={false}
      />,
    );

    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.getByText('24% complete')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Update progress' }));
    await user.clear(screen.getByLabelText('Current page'));
    await user.type(screen.getByLabelText('Current page'), '150');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(updateProgress).toHaveBeenCalledWith({
      id: 'entry-1',
      currentPage: 150,
    });
  });

  it('exposes status and remove actions in the overflow menu', async () => {
    const user = userEvent.setup();
    render(
      <LibraryEntryCard
        entry={entry({ status: 'CURRENTLY_READING', currentPage: 40 })}
        book={book}
        bookLoading={false}
      />,
    );

    await user.click(screen.getByRole('button', { name: /More actions for Dune/i }));
    await user.click(screen.getByRole('menuitem', { name: 'Mark as read' }));
    expect(updateStatus).toHaveBeenCalledWith({
      id: 'entry-1',
      status: 'READ',
    });

    await user.click(screen.getByRole('button', { name: /More actions for Dune/i }));
    await user.click(
      screen.getByRole('menuitem', { name: 'Remove from library' }),
    );
    expect(removeEntry).toHaveBeenCalledWith('entry-1');
  });

  it('exposes Report incorrect cover in the overflow menu', async () => {
    const user = userEvent.setup();
    render(
      <LibraryEntryCard
        entry={entry()}
        book={book}
        bookLoading={false}
      />,
    );

    expect(screen.queryByTestId('report-dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: /More actions for Dune/i }));
    await user.click(
      screen.getByRole('menuitem', { name: 'Report incorrect cover' }),
    );
    expect(screen.getByTestId('report-dialog')).toBeTruthy();
  });
});
