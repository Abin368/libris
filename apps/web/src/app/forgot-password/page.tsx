'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';

import { PasswordField } from '@/components/auth/password-field';
import { ApiError, api } from '@/lib/api-client';

type Step = 'email' | 'otp' | 'password' | 'success';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [expiresIn, setExpiresIn] = useState(0);
  const [resendAvailableIn, setResendAvailableIn] = useState(0);

  useEffect(() => {
    if (expiresIn <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setExpiresIn((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresIn > 0]);

  useEffect(() => {
    if (resendAvailableIn <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setResendAvailableIn((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAvailableIn > 0]);

  async function onRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = await api.requestPasswordReset(email);
      setChallengeId(result.challengeId);
      setExpiresIn(result.expiresIn);
      setResendAvailableIn(result.resendAvailableIn);
      setStep('otp');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not start password reset',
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
      const result = await api.verifyPasswordReset(challengeId, otp);
      setResetToken(result.resetToken);
      setStep('password');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not verify the code',
      );
    } finally {
      setPending(false);
    }
  }

  async function onComplete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetToken) {
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setError(null);
    setPending(true);
    try {
      await api.completePasswordReset(resetToken, password, confirmPassword);
      setStep('success');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not update password',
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
      const result = await api.resendPasswordReset(challengeId);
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
        <h1 className="mt-4 text-2xl font-semibold text-ink">
          {step === 'success' ? 'Password updated' : 'Reset your password'}
        </h1>
        <p className="mt-2 text-base text-secondary">
          {step === 'email' &&
            'Enter the email linked to your Libris account.'}
          {step === 'otp' &&
            'Enter the six-digit code we sent to your email.'}
          {step === 'password' &&
            'Choose a new password with at least 12 characters.'}
          {step === 'success' &&
            'You can now sign in with your new password.'}
        </p>

        {step === 'email' ? (
          <form onSubmit={onRequest} className="mt-8 space-y-5">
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
            {error ? <p className="text-base text-red-300">{error}</p> : null}
            <button
              type="submit"
              disabled={pending}
              className="btn-primary w-full"
            >
              {pending ? 'Sending…' : 'Send reset code'}
            </button>
          </form>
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
              {pending ? 'Verifying…' : 'Verify code'}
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
          </form>
        ) : null}

        {step === 'password' ? (
          <form onSubmit={onComplete} className="mt-8 space-y-5">
            <PasswordField
              id="new-password"
              name="new-password"
              label="New password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <PasswordField
              id="confirm-password"
              name="confirm-password"
              label="Confirm password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
            {error ? <p className="text-base text-red-300">{error}</p> : null}
            <button
              type="submit"
              disabled={pending}
              className="btn-primary w-full"
            >
              {pending ? 'Updating…' : 'Update password'}
            </button>
          </form>
        ) : null}

        {step === 'success' ? (
          <div className="mt-8 space-y-5">
            <p className="text-base text-secondary">
              Your password has been changed and existing sessions were signed
              out for security.
            </p>
            <Link href="/login" className="btn-primary inline-flex w-full justify-center">
              Back to sign in
            </Link>
          </div>
        ) : null}

        {step !== 'success' ? (
          <p className="mt-6 text-base text-secondary">
            Remembered it?{' '}
            <Link
              href="/login"
              className="font-semibold text-accent underline underline-offset-2 hover:text-accent-hover"
            >
              Sign in
            </Link>
          </p>
        ) : null}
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
