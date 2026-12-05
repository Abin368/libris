import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AdminAdminsPage from '@/app/admin/admins/page';
import { ApiError } from '@/lib/api-client';

const apiMocks = vi.hoisted(() => ({
  listAdmins: vi.fn(),
  createAdmin: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  role: 'ADMIN' as 'ADMIN' | 'USER' | null,
  accessToken: 'admin-token' as string | null,
}));

vi.mock('@/lib/api-client', async () => {
  class ApiErrorMock extends Error {
    readonly status: number;
    readonly body: unknown;
    constructor(status: number, message: string, body: unknown = null) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.body = body;
    }
  }
  return {
    ApiError: ApiErrorMock,
    api: {
      listAdmins: apiMocks.listAdmins,
      createAdmin: apiMocks.createAdmin,
    },
  };
});

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (
    selector: (state: {
      role: 'ADMIN' | 'USER' | null;
      accessToken: string | null;
    }) => unknown,
  ) => selector(authState),
}));

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return render(<AdminAdminsPage />, { wrapper });
}

describe('AdminAdminsPage', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    authState.role = 'ADMIN';
    authState.accessToken = 'admin-token';
    apiMocks.listAdmins.mockReset();
    apiMocks.createAdmin.mockReset();
    apiMocks.listAdmins.mockResolvedValue([
      {
        id: 'admin-1',
        email: 'existing@example.com',
        role: 'ADMIN',
      },
    ]);
  });

  it('lists administrators', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText('existing@example.com')).toBeTruthy();
    });
    expect(apiMocks.listAdmins).toHaveBeenCalled();
  });

  it('creates an administrator and refreshes the list', async () => {
    const user = userEvent.setup();
    apiMocks.createAdmin.mockResolvedValue({
      id: 'admin-2',
      email: 'new@example.com',
      role: 'ADMIN',
    });
    apiMocks.listAdmins
      .mockResolvedValueOnce([
        { id: 'admin-1', email: 'existing@example.com', role: 'ADMIN' },
      ])
      .mockResolvedValueOnce([
        { id: 'admin-1', email: 'existing@example.com', role: 'ADMIN' },
        { id: 'admin-2', email: 'new@example.com', role: 'ADMIN' },
      ]);

    renderPage();
    await waitFor(() => {
      expect(screen.getByText('existing@example.com')).toBeTruthy();
    });

    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(
      screen.getByLabelText('Temporary password'),
      'TemporaryPass12',
    );
    await user.click(
      screen.getByRole('button', { name: 'Create administrator' }),
    );

    await waitFor(() => {
      expect(apiMocks.createAdmin).toHaveBeenCalledWith({
        email: 'new@example.com',
        temporaryPassword: 'TemporaryPass12',
      });
    });
    await waitFor(() => {
      expect(screen.getByText(/administrator new@example.com was created/i)).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByText('new@example.com')).toBeTruthy();
    });
    expect(screen.queryByDisplayValue('TemporaryPass12')).toBeNull();
  });

  it('shows a clear message for duplicate emails', async () => {
    const user = userEvent.setup();
    apiMocks.createAdmin.mockRejectedValue(
      new ApiError(409, 'An account with this email already exists', null),
    );

    renderPage();
    await user.type(screen.getByLabelText('Email'), 'existing@example.com');
    await user.type(
      screen.getByLabelText('Temporary password'),
      'TemporaryPass12',
    );
    await user.click(
      screen.getByRole('button', { name: 'Create administrator' }),
    );

    await waitFor(() => {
      expect(
        screen.getByText(/account with this email already exists/i),
      ).toBeTruthy();
    });
  });
});
