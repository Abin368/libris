'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { ApiError } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

export default function RegisterPage() {
  const register = useAuthStore((state) => state.register);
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
      await register(email, password);
      router.replace('/onboarding/genres');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not create account',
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
        <h1 className="mt-4 text-2xl font-semibold text-ink">Create account</h1>
        <p className="mt-2 text-base text-secondary">
          Password must be at least 12 characters.
        </p>

        <form onSubmit={onSubmit} className="mt-8 space-y-5">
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
          <label className="block space-y-2 text-base">
            <span className="font-medium text-ink">Password</span>
            <input
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="input-field"
            />
          </label>
          {error ? <p className="text-base text-red-300">{error}</p> : null}
          <button type="submit" disabled={pending} className="btn-primary w-full">
            {pending ? 'Creating…' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-base text-secondary">
          Already have an account?{' '}
          <Link
            href="/login"
            className="font-semibold text-accent underline underline-offset-2 hover:text-accent-hover"
          >
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
