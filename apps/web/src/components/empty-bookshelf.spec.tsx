import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EmptyBookshelf } from '@/components/empty-bookshelf';

afterEach(() => {
  cleanup();
});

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

describe('EmptyBookshelf', () => {
  it('renders the featured library empty state with illustration and CTA', () => {
    const { container } = render(
      <EmptyBookshelf variant="library" showIllustration />,
    );

    expect(
      screen.getByText('Your bookshelf is waiting for its first story.'),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Discover books' }).getAttribute('href'),
    ).toBe('/');
    expect(container.querySelector('.empty-bookshelf__art')).toBeTruthy();
    expect(
      container.querySelector('.empty-bookshelf__art')?.getAttribute(
        'aria-hidden',
      ),
    ).toBe('true');
  });

  it('keeps category empty states compact without repeating the large art', () => {
    const { container } = render(
      <EmptyBookshelf
        variant="currently-reading"
        showIllustration={false}
      />,
    );

    expect(
      screen.getByText('Nothing on your nightstand yet.'),
    ).toBeTruthy();
    expect(container.querySelector('.empty-bookshelf__art')).toBeNull();
    expect(
      container.querySelector('.empty-bookshelf--compact'),
    ).toBeTruthy();
  });
});
