'use client';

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
  const [error, setError] = useState<string | null>(null);

  function continueWithSelection() {
    if (selected.length === 0) {
      setError('Select at least one genre, or skip for now.');
      return;
    }
    setError(null);
    completeOnboarding();
    router.replace('/');
  }

  function skip() {
    setError(null);
    skipOnboarding();
    router.replace('/');
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center px-4 py-10">
      <div className="rounded-2xl border border-ink/10 bg-white/85 p-8 shadow-sm backdrop-blur">
        <p className="font-display text-4xl text-ink">Libris</p>
        <h1 className="mt-3 text-2xl font-semibold text-ink">
          What do you like to read?
        </h1>
        <p className="mt-2 text-sm text-ink/65">
          Choose one or more genres. These shape your discovery shelves. You can
          change them later.
        </p>
        <p className="mt-2 rounded-md bg-ink/5 px-3 py-2 text-xs text-ink/60">
          Preferences are stored on this device for now (provisional). Server-side
          preference storage needs a User Service preferences API.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                className={`rounded-xl border px-3 py-3 text-left text-sm transition ${
                  active
                    ? 'border-teal bg-teal text-paper shadow-sm'
                    : 'border-ink/15 bg-white text-ink hover:border-teal/40'
                }`}
              >
                <span className="font-medium">{genre.label}</span>
                <span className="mt-1 block text-[11px] opacity-80">
                  {active ? 'Selected' : 'Tap to select'}
                </span>
              </button>
            );
          })}
        </div>

        {error ? <p className="mt-4 text-sm text-red-700">{error}</p> : null}

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={continueWithSelection}
            className="rounded-lg bg-teal px-4 py-2.5 text-sm font-medium text-paper hover:bg-teal-deep"
          >
            Continue
          </button>
          <button
            type="button"
            onClick={skip}
            className="rounded-lg border border-ink/15 px-4 py-2.5 text-sm text-ink/75"
          >
            Skip for now
          </button>
        </div>
      </div>
    </main>
  );
}
