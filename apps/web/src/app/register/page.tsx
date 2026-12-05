'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { GoogleSignInButton } from '@/components/auth/google-sign-in-button';
import { PasswordField } from '@/components/auth/password-field';
import { ApiError, api } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

type Step = 'details' | 'otp';

export default function RegisterPage() {
  const completeRegistration = useAuthStore(
    (state) => state.completeRegistration,
  );
  const router = useRouter();
  const [step, setStep] = useState<Step>('details');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [expiresIn, setExpiresIn] = useState(0);
  const [resendAvailableIn, setResendAvailableIn] = useState(0);

  const expiryActive = expiresIn > 0;
  const resendCooldownActive = resendAvailableIn > 0;

  useEffect(() => {
    if (!expiryActive) {
      return;
    }
    const timer = window.setInterval(() => {
      setExpiresIn((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiryActive]);

  useEffect(() => {
    if (!resendCooldownActive) {
      return;
    }
    const timer = window.setInterval(() => {
      setResendAvailableIn((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownActive]);

  async function onStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = await api.startRegistration(email, password);
      setChallengeId(result.challengeId);
      setExpiresIn(result.expiresIn);
      setResendAvailableIn(result.resendAvailableIn);
      setOtp('');
      setStep('otp');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not start registration',
      );
    } finally {
      setPending(false);
    }
  }

  async function onVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challengeId) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      await completeRegistration(challengeId, otp);
      router.replace('/onboarding/genres');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not verify the code',
      );
    } finally {
      setPending(false);
    }
  }

  async function onResend() {
    if (!challengeId || resendAvailableIn > 0 || pending) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      const result = await api.resendRegistration(challengeId);
      setChallengeId(result.challengeId);
      setExpiresIn(result.expiresIn);
      setResendAvailableIn(result.resendAvailableIn);
      setOtp('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const body = err.body as { resendAvailableIn?: number } | null;
        if (typeof body?.resendAvailableIn === 'number') {
          setResendAvailableIn(body.resendAvailableIn);
        }
      }
      setError(
        err instanceof ApiError ? err.message : 'Could not resend the code',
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
          {step === 'details'
            ? 'Password must be at least 12 characters.'
            : 'Enter the six-digit code we sent to your email.'}
        </p>

        {step === 'details' ? (
          <>
            <div className="mt-8">
              <GoogleSignInButton returnTo="/oauth/callback" />
            </div>

            <div className="my-6 flex items-center gap-3 text-sm text-muted">
              <div className="h-px flex-1 bg-border" />
              <span>or</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <form onSubmit={onStart} className="space-y-5">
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
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              {error ? <p className="text-base text-red-300">{error}</p> : null}
              <button
                type="submit"
                disabled={pending}
                className="btn-primary w-full"
              >
                {pending ? 'Sending…' : 'Send verification code'}
              </button>
            </form>
          </>
        ) : null}

        {step === 'otp' ? (
          <form onSubmit={onVerify} className="mt-8 space-y-5">
            <label className="block space-y-2 text-base">
              <span className="font-medium text-ink">One-time code</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                autoComplete="one-time-code"
                value={otp}
                onChange={(event) =>
                  setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))
                }
                className="input-field tracking-[0.35em]"
              />
            </label>
            <p className="text-sm text-muted">
              {expiresIn > 0
                ? `Code expires in ${formatSeconds(expiresIn)}.`
                : 'Code expired. Request a new one.'}
            </p>
            {error ? <p className="text-base text-red-300">{error}</p> : null}
            <button
              type="submit"
              disabled={pending || otp.length !== 6 || expiresIn <= 0}
              className="btn-primary w-full"
            >
              {pending ? 'Verifying…' : 'Verify and create account'}
            </button>
            <button
              type="button"
              disabled={pending || resendAvailableIn > 0}
              onClick={() => void onResend()}
              className="btn-secondary w-full"
            >
              {resendAvailableIn > 0
                ? `Resend in ${formatSeconds(resendAvailableIn)}`
                : 'Resend code'}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setStep('details');
                setChallengeId(null);
                setOtp('');
                setError(null);
              }}
              className="w-full text-base font-semibold text-accent underline underline-offset-2 hover:text-accent-hover"
            >
              Use a different email
            </button>
          </form>
        ) : null}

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

function formatSeconds(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes <= 0) {
    return `${seconds}s`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
