'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { PasswordField } from '@/components/auth/password-field';
import { api, ApiError } from '@/lib/api-client';
import type { AdminAccount } from '@/lib/types';
import { useAuthStore } from '@/stores/auth-store';

export default function AdminAdminsPage() {
  const role = useAuthStore((state) => state.role);
  const accessToken = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();

  const [email, setEmail] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const adminsQuery = useQuery({
    queryKey: ['admin-accounts'],
    queryFn: () => api.listAdmins(),
    enabled: Boolean(accessToken) && role === 'ADMIN',
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.createAdmin({
        email: email.trim(),
        temporaryPassword,
      }),
    onSuccess: async (created) => {
      setFormError(null);
      setSuccessMessage(
        `Administrator ${created.email} was created. Share the temporary password securely; it will not be shown again.`,
      );
      setEmail('');
      setTemporaryPassword('');
      await queryClient.invalidateQueries({ queryKey: ['admin-accounts'] });
    },
    onError: (err: unknown) => {
      setSuccessMessage(null);
      if (err instanceof ApiError && err.status === 409) {
        setFormError(
          'An account with this email already exists. Choose a different email.',
        );
        return;
      }
      setFormError(
        err instanceof ApiError
          ? err.message
          : 'Could not create administrator',
      );
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    if (!email.trim()) {
      setFormError('Enter an email address.');
      return;
    }
    if (temporaryPassword.length < 12 || temporaryPassword.length > 128) {
      setFormError('Temporary password must be between 12 and 128 characters.');
      return;
    }

    createMutation.mutate();
  }

  const admins = adminsQuery.data ?? [];

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
          Access control
        </p>
        <h1 className="font-display text-4xl text-ink">Administrators</h1>
        <p className="max-w-2xl text-base text-secondary">
          Create additional administrator accounts with a temporary password.
          Only existing administrators can perform this action.
        </p>
      </section>

      <section className="rounded-2xl border border-border bg-surface/80 p-5 sm:p-6">
        <h2 className="font-display text-2xl text-ink">Create administrator</h2>
        <form onSubmit={onSubmit} className="mt-5 space-y-5" noValidate>
          <label className="block space-y-2 text-base">
            <span className="font-medium text-ink">Email</span>
            <input
              className="input-field"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="admin@example.com"
              required
            />
          </label>

          <PasswordField
            label="Temporary password"
            name="temporaryPassword"
            autoComplete="new-password"
            value={temporaryPassword}
            onChange={(event) => setTemporaryPassword(event.target.value)}
            minLength={12}
            maxLength={128}
            required
          />

          {formError ? (
            <div className="state-panel-error" role="alert">
              {formError}
            </div>
          ) : null}

          {successMessage ? (
            <div
              className="rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-ink"
              role="status"
            >
              {successMessage}
            </div>
          ) : null}

          <button
            type="submit"
            className="btn-primary"
            disabled={createMutation.isPending}
          >
            {createMutation.isPending
              ? 'Creating…'
              : 'Create administrator'}
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <h2 className="font-display text-2xl text-ink">Administrator list</h2>
          <button
            type="button"
            className="btn-ghost text-sm"
            onClick={() => void adminsQuery.refetch()}
            disabled={adminsQuery.isFetching}
          >
            Refresh
          </button>
        </div>

        {adminsQuery.isLoading ? (
          <p className="state-muted">Loading administrators…</p>
        ) : null}

        {adminsQuery.isError ? (
          <div className="state-panel-error">
            {adminsQuery.error instanceof ApiError
              ? adminsQuery.error.message
              : 'Failed to load administrators'}
          </div>
        ) : null}

        {adminsQuery.isSuccess && admins.length === 0 ? (
          <p className="state-muted">No administrators found.</p>
        ) : null}

        {admins.length > 0 ? (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface/80">
            {admins.map((admin: AdminAccount) => (
              <li
                key={admin.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
              >
                <div>
                  <p className="font-medium text-ink">{admin.email}</p>
                  <p className="mt-0.5 text-xs text-muted">{admin.id}</p>
                </div>
                <span className="rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-accent">
                  {admin.role}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
