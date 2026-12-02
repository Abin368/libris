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
      <div className="rounded-2xl border border-ink/10 bg-white/80 p-8 shadow-sm backdrop-blur">
        <p className="font-display text-4xl text-ink">Libris</p>
        <h1 className="mt-3 text-xl font-semibold text-ink">Create account</h1>
        <p className="mt-1 text-sm text-ink/60">
          Password must be at least 12 characters.
        </p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <label className="block space-y-1 text-sm">
            <span>Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-lg border border-ink/15 bg-white px-3 py-2 outline-none ring-teal/30 focus:ring-2"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Password</span>
            <input
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-lg border border-ink/15 bg-white px-3 py-2 outline-none ring-teal/30 focus:ring-2"
            />
          </label>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-lg bg-teal px-4 py-2.5 text-sm font-medium text-paper hover:bg-teal-deep disabled:opacity-60"
          >
            {pending ? 'Creating…' : 'Create account'}
          </button>
        </form>

        <p className="mt-5 text-sm text-ink/65">
          Already have an account?{' '}
          <Link href="/login" className="font-medium text-teal underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
