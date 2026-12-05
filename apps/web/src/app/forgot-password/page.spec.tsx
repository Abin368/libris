import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  verifyPasswordReset: vi.fn(),
  resendPasswordReset: vi.fn(),
  completePasswordReset: vi.fn(),
}));

vi.mock('@/lib/api-client', () => ({
  ApiError: class ApiError extends Error {
    status: number;
    body: unknown;
    constructor(status: number, message: string, body: unknown) {
      super(message);
      this.status = status;
      this.body = body;
    }
  },
  api: apiMocks,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import ForgotPasswordPage from '@/app/forgot-password/page';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ForgotPasswordPage', () => {
  it('walks through email → OTP → password → success', async () => {
    apiMocks.requestPasswordReset.mockResolvedValue({
      message: 'ok',
      challengeId: 'challenge-1',
      expiresIn: 300,
      resendAvailableIn: 60,
    });
    apiMocks.verifyPasswordReset.mockResolvedValue({
      resetToken: 'reset-token',
      expiresIn: 600,
    });
    apiMocks.completePasswordReset.mockResolvedValue({
      message: 'Password updated',
    });

    render(<ForgotPasswordPage />);

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'user@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send reset code/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/one-time code/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/one-time code/i), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: /verify code/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/^new password$/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/^new password$/i), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByText(/password updated/i)).toBeTruthy();
      expect(
        screen.getByRole('link', { name: /back to sign in/i }),
      ).toBeTruthy();
    });
  });

  it('blocks resend while cooldown is active', async () => {
    apiMocks.requestPasswordReset.mockResolvedValue({
      message: 'ok',
      challengeId: 'challenge-1',
      expiresIn: 300,
      resendAvailableIn: 60,
    });

    render(<ForgotPasswordPage />);
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'user@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send reset code/i }));

    await waitFor(() => {
      const resend = screen.getByRole('button', {
        name: /resend in/i,
      }) as HTMLButtonElement;
      expect(resend.disabled).toBe(true);
    });
  });
});
