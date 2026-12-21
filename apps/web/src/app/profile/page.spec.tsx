import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MyProfilePage from '@/app/profile/page';
import { ApiError } from '@/lib/api-client';
import type { ProfileResponse } from '@/lib/types';

const apiMock = vi.hoisted(() => ({
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  myFollowCounts: vi.fn(),
  listFriends: vi.fn(),
}));

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  api: apiMock,
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (
    selector: (state: { accessToken: string | null; userId: string | null }) => unknown,
  ) => selector({ accessToken: 'token', userId: 'me' }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/components/site-header', () => ({
  SiteHeader: () => <header />,
}));

const baseProfile: ProfileResponse = {
  id: 'me',
  librisId: 'LB-7K3M9QX2',
  displayName: 'Ada Lovelace',
  bio: null,
  avatarUrl: null,
  preferredGenres: ['fantasy'],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MyProfilePage />
    </QueryClientProvider>,
  );
}

describe('MyProfilePage', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
    apiMock.getProfile.mockResolvedValue(baseProfile);
    apiMock.myFollowCounts.mockResolvedValue({ followers: 3, following: 5 });
    apiMock.listFriends.mockResolvedValue({ items: [], total: 2, limit: 1, offset: 0 });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows the reader details, Libris ID and connection counts', async () => {
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Ada Lovelace' }),
    ).toBeTruthy();
    expect(screen.getByText('LB-7K3M9QX2')).toBeTruthy();
    expect(screen.getByText('No bio yet.')).toBeTruthy();
    expect(await screen.findByText('2')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('5')).toBeTruthy();
    expect(apiMock.listFriends).toHaveBeenCalledWith({ limit: 1, offset: 0 });
    expect(
      screen
        .getByRole('link', { name: 'View your public profile and activity' })
        .getAttribute('href'),
    ).toBe('/users/me');
  });

  it('copies the Libris ID to the clipboard', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    renderPage();

    await user.click(
      await screen.findByRole('button', { name: 'Copy Libris ID LB-7K3M9QX2' }),
    );

    expect(writeText).toHaveBeenCalledWith('LB-7K3M9QX2');
    expect(await screen.findByText('Libris ID copied to clipboard.')).toBeTruthy();
  });

  it('saves only the changed fields', async () => {
    const user = userEvent.setup();
    apiMock.updateProfile.mockResolvedValue({ ...baseProfile, bio: 'Loves maths.' });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Edit profile' }));
    await user.type(screen.getByLabelText('Bio'), 'Loves maths.');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));

    expect(apiMock.updateProfile).toHaveBeenCalledWith({ bio: 'Loves maths.' });
    expect(await screen.findByText('Profile saved.')).toBeTruthy();
    expect(screen.getByText('Loves maths.')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Edit profile' })).toBeNull();
  });

  it('blocks a blank display name before calling the API', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Edit profile' }));
    await user.clear(screen.getByLabelText('Display name'));

    expect(screen.getByText('Display name cannot be empty.')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Save profile' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(apiMock.updateProfile).not.toHaveBeenCalled();
  });

  it('keeps the draft and shows an error when saving fails', async () => {
    const user = userEvent.setup();
    apiMock.updateProfile.mockRejectedValue(new ApiError(429, 'slow down', null));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Edit profile' }));
    await user.type(screen.getByLabelText('Bio'), 'Draft bio');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));

    expect(
      await screen.findByText('Too many updates. Try again shortly.'),
    ).toBeTruthy();
    expect((screen.getByLabelText('Bio') as HTMLTextAreaElement).value).toBe(
      'Draft bio',
    );
  });

  it('offers a retry when the profile cannot be loaded', async () => {
    apiMock.getProfile.mockRejectedValue(new ApiError(503, 'down', null));
    renderPage();

    expect(await screen.findByText('Could not load your profile.')).toBeTruthy();
    apiMock.getProfile.mockResolvedValue(baseProfile);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Ada Lovelace' })).toBeTruthy(),
    );
  });
});
