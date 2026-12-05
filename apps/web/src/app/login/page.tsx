'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { GoogleSignInButton } from '@/components/auth/google-sign-in-button';
import { PasswordField } from '@/components/auth/password-field';
import { ApiError } from '@/lib/api-client';
import { postAuthDestination } from '@/lib/portal-routing';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

export default function LoginPage() {
  const login = useAuthStore((state) => state.login);
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await login(email, password);
      const { role } = useAuthStore.getState();
      const completedOnboarding =
        useGenrePreferencesStore.getState().completedOnboarding;
      router.replace(postAuthDestination(role, completedOnboarding));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not sign in',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="surface-panel">
        <Link
          href="/"
          className="font-display text-4xl tracking-tight text-accent"
        >
          Libris
        </Link>
        <h1 className="mt-4 text-2xl font-semibold text-ink">Sign in</h1>
        <p className="mt-2 text-base text-secondary">
          Continue to your discovery shelves.
        </p>

        <div className="mt-8">
          <GoogleSignInButton />
        </div>

        <div className="my-6 flex items-center gap-3 text-sm text-muted">
          <div className="h-px flex-1 bg-border" />
          <span>or</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={onSubmit} className="space-y-5">
          <label className="block space-y-2 text-base">
            <span className="font-medium text-ink">Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="input-field"
            />
          </label>
          <PasswordField
            label="Password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="text-sm font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
            >
              Forgot password?
            </Link>
          </div>
          {error ? <p className="text-base text-red-300">{error}</p> : null}
          <button type="submit" disabled={pending} className="btn-primary w-full">
            {pending ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="mt-6 text-base text-secondary">
          New here?{' '}
          <Link
            href="/register"
            className="font-semibold text-accent underline underline-offset-2 hover:text-accent-hover"
          >
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}
