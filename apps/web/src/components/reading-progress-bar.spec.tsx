import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReadingProgressBar } from '@/components/library-entry-card';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('ReadingProgressBar', () => {
  it('animates width via CSS class and keeps the percent readable', () => {
    const { container } = render(
      <ReadingProgressBar
        percent={42}
        currentPage={42}
        totalPages={100}
      />,
    );

    expect(screen.getByText('42% complete')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(
      '42',
    );
    expect(container.querySelector('.reading-progress-fill')).toBeTruthy();
  });

  it('celebrates only when progress newly reaches 100%', async () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <ReadingProgressBar
        percent={90}
        currentPage={90}
        totalPages={100}
      />,
    );

    expect(screen.queryByText('Finished')).toBeNull();

    rerender(
      <ReadingProgressBar
        percent={100}
        currentPage={100}
        totalPages={100}
      />,
    );
    expect(screen.getByText('Finished')).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(950);
    });
    expect(screen.queryByText('Finished')).toBeNull();

    rerender(
      <ReadingProgressBar
        percent={100}
        currentPage={100}
        totalPages={100}
      />,
    );
    expect(screen.queryByText('Finished')).toBeNull();
  });

  it('does not celebrate when first rendered already at 100%', () => {
    render(
      <ReadingProgressBar
        percent={100}
        currentPage={100}
        totalPages={100}
      />,
    );

    expect(screen.queryByText('Finished')).toBeNull();
    expect(screen.getByText('100% complete')).toBeTruthy();
  });
});
