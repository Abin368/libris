import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StarRating } from '@/components/reviews/star-rating';

afterEach(() => {
  cleanup();
});

describe('StarRating', () => {
  it('allows keyboard-accessible rating selection', () => {
    const onChange = vi.fn();
    render(<StarRating value={3} onChange={onChange} />);

    const threeStars = screen.getByRole('radio', { name: '3 stars' });
    expect(threeStars.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    expect(onChange).toHaveBeenCalledWith(5);

    fireEvent.keyDown(threeStars, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith(4);
  });

  it('renders a read-only image for display averages', () => {
    render(<StarRating value={4} readOnly />);
    expect(screen.getByRole('img', { name: '4 out of 5 stars' })).toBeTruthy();
  });
});
