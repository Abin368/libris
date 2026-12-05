'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';

import { PasswordField } from '@/components/auth/password-field';
import { BookPageLoader } from '@/components/book-page-loader';
import { ApiError, api } from '@/lib/api-client';
import { postAuthDestination } from '@/lib/portal-routing';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

function OAuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const bootstrap = useAuthStore((state) => state.bootstrap);
  const setSessionUser = useAuthStore((state) => state.setSessionUser);
  const completedOnboarding = useGenrePreferencesStore(
    (state) => state.completedOnboarding,
  );

  const oauth = searchParams.get('oauth');
  const errorCode = searchParams.get('error');
  const linkChallengeId = searchParams.get('linkChallengeId');

  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<'loading' | 'link' | 'error'>(
    oauth === 'link_required' ? 'link' : 'loading',
  );

  useEffect(() => {
    if (oauth === 'link_required') {
      setStatus('link');
      return;
    }

    if (oauth === 'error') {
      setStatus('error');
      setError(describeOAuthError(errorCode));
      return;
    }

    if (oauth !== 'success') {
      setStatus('error');
      setError('Unexpected OAuth response.');
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        await bootstrap();
        if (cancelled) {
          return;
        }
        const { accessToken: token, role } = useAuthStore.getState();
        if (!token) {
          setStatus('error');
          setError('Signed in with Google, but the session could not be loaded.');
          return;
        }
        router.replace(postAuthDestination(role, completedOnboarding));
      } catch {
        if (!cancelled) {
          setStatus('error');
          setError('Could not complete Google sign-in.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bootstrap, completedOnboarding, errorCode, oauth, router]);

  async function onLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!linkChallengeId) {
      setError('Missing link challenge.');
      return;
    }
    setError(null);
    setPending(true);
    try {
      const session = await api.linkGoogleAccount(linkChallengeId, password);
      setSessionUser(session.user.id, session.user.role);
      router.replace(
        postAuthDestination(session.user.role, completedOnboarding),
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not link your Google account',
      );
    } finally {
      setPending(false);
    }
  }

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <BookPageLoader message="Finishing Google sign-in..." size="full" />
      </div>
    );
  }

  if (status === 'link') {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
        <div className="surface-panel">
          <Link
            href="/"
            className="font-display text-4xl tracking-tight text-accent"
          >
            Libris
          </Link>
          <h1 className="mt-4 text-2xl font-semibold text-ink">
            Link Google to your account
          </h1>
          <p className="mt-2 text-base text-secondary">
            An account with this email already exists. Enter your Libris
            password to securely connect Google sign-in.
          </p>
          <form onSubmit={onLink} className="mt-8 space-y-5">
            <PasswordField
              label="Password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            {error ? <p className="text-base text-red-300">{error}</p> : null}
            <button
              type="submit"
              disabled={pending}
              className="btn-primary w-full"
            >
              {pending ? 'Linking…' : 'Link and continue'}
            </button>
          </form>
          <p className="mt-6 text-base text-secondary">
            <Link
              href="/login"
              className="font-semibold text-accent underline underline-offset-2 hover:text-accent-hover"
            >
              Back to sign in
            </Link>
          </p>
        </div>
      </main>
    );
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
        <h1 className="mt-4 text-2xl font-semibold text-ink">
          Google sign-in failed
        </h1>
        <p className="mt-2 text-base text-secondary">
          {error ?? 'Something went wrong during Google sign-in.'}
        </p>
        <Link
          href="/login"
          className="btn-primary mt-8 inline-flex w-full justify-center"
        >
          Back to sign in
        </Link>
      </div>
    </main>
  );
}

function describeOAuthError(code: string | null): string {
  switch (code) {
    case 'cancelled':
      return 'Google sign-in was cancelled.';
    case 'invalid_state':
      return 'This sign-in link expired or was already used. Please try again.';
    case 'unverified_email':
      return 'Google did not provide a verified email address.';
    case 'account_conflict':
      return 'This Google account cannot be linked automatically.';
    case 'provider_error':
      return 'Google returned an error. Please try again.';
    default:
      return 'Google sign-in could not be completed.';
  }
}

export default function OAuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center px-4">
          <BookPageLoader message="Finishing Google sign-in..." size="full" />
        </div>
      }
    >
      <OAuthCallbackContent />
    </Suspense>
  );
}
