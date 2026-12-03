import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReviewForm } from '@/components/reviews/review-form';

afterEach(() => {
  cleanup();
});

describe('ReviewForm', () => {
  it('blocks submit without a rating and validates whitespace-only text', async () => {
    const onSubmit = vi.fn();
    render(<ReviewForm onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Submit rating' }));
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: '4 stars' }));
    fireEvent.change(screen.getByPlaceholderText(/Share what stood out/i), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit rating' }));

    await waitFor(() => {
      expect(
        screen.getByText('Review text cannot be only whitespace'),
      ).toBeTruthy();
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits a rating-only contribution and disables while pending', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <ReviewForm onSubmit={onSubmit} pending={false} />,
    );

    fireEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit rating' }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ rating: 5, reviewText: null });
    });

    rerender(<ReviewForm onSubmit={onSubmit} pending />);
    expect(
      (screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
