'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { SUPPORTED_GENRES, type GenreId } from '@/lib/genres';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

export default function GenreOnboardingPage() {
  const router = useRouter();
  const selected = useGenrePreferencesStore((state) => state.genres);
  const toggleGenre = useGenrePreferencesStore((state) => state.toggleGenre);
  const completeOnboarding = useGenrePreferencesStore(
    (state) => state.completeOnboarding,
  );
  const skipOnboarding = useGenrePreferencesStore(
    (state) => state.skipOnboarding,
  );
  const persistPreferencesToServer = useGenrePreferencesStore(
    (state) => state.persistPreferencesToServer,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function continueWithSelection() {
    if (selected.length === 0) {
      setError('Select at least one genre, or skip for now.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      completeOnboarding();
      await persistPreferencesToServer(selected);
      router.replace('/');
    } catch {
      setError('Could not save preferences to your account. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function skip() {
    setError(null);
    setBusy(true);
    try {
      skipOnboarding();
      await persistPreferencesToServer(selected);
      router.replace('/');
    } catch {
      setError('Could not save preferences to your account. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center px-4 py-10">
      <div className="surface-panel">
        <Link
          href="/"
          className="font-display text-4xl tracking-tight text-accent"
        >
          Libris
        </Link>
        <h1 className="mt-4 text-3xl font-semibold text-ink">
          What do you like to read?
        </h1>
        <p className="mt-3 text-base text-secondary">
          Choose one or more genres. These shape discovery and recommendations.
          Preferences sync to your Libris account so they follow you across
          devices.
        </p>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SUPPORTED_GENRES.map((genre) => {
            const active = selected.includes(genre.id as GenreId);
            return (
              <button
                key={genre.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setError(null);
                  toggleGenre(genre.id);
                }}
                className={`rounded-xl border px-3.5 py-3.5 text-left text-base transition ${
                  active
                    ? 'border-accent bg-accent text-canvas shadow-glow-sm'
                    : 'border-border bg-surface text-ink hover:border-accent/50'
                }`}
              >
                <span className="font-semibold">{genre.label}</span>
                <span
                  className={`mt-1 block text-sm ${
                    active ? 'text-canvas/80' : 'text-muted'
                  }`}
                >
                  {active ? 'Selected' : 'Tap to select'}
                </span>
              </button>
            );
          })}
        </div>

        {error ? <p className="mt-5 text-base text-red-300">{error}</p> : null}

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void continueWithSelection()}
            disabled={busy}
            className="btn-primary"
          >
            {busy ? 'Saving…' : 'Continue'}
          </button>
          <button
            type="button"
            onClick={() => void skip()}
            disabled={busy}
            className="btn-secondary"
          >
            Skip for now
          </button>
        </div>
      </div>
    </main>
  );
}
