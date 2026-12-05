import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GoogleSignInButton } from '@/components/auth/google-sign-in-button';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('GoogleSignInButton', () => {
  it('starts Google OAuth through the gateway and navigates to Google', async () => {
    const assign = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        origin: 'http://localhost:3004',
        assign,
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?x=1',
        }),
      }),
    );

    render(<GoogleSignInButton />);
    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/auth/oauth/google/start?'),
        expect.objectContaining({ method: 'GET', credentials: 'include' }),
      );
      expect(assign).toHaveBeenCalledWith(
        'https://accounts.google.com/o/oauth2/v2/auth?x=1',
      );
    });
  });

  it('shows an error when Google start fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
      }),
    );

    render(<GoogleSignInButton />);
    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/google sign-in is unavailable right now/i),
      ).toBeTruthy();
    });
  });
});
