'use client';

/**
 * Provisional client-side genre preference persistence.
 *
 * User Service currently supports only displayName / bio / avatarUrl on
 * profiles. Until a preferences API exists, selected genres are stored in
 * localStorage (non-sensitive IDs only) and passed to discovery as `genres`.
 *
 * Later: persist via User Service (or Recommendation Service) and sync here.
 */

import { create } from 'zustand';

import {
  type GenreId,
  genresToDiscoveryQuery,
  normalizeGenreIds,
} from '@/lib/genres';

const STORAGE_KEY = 'libris.genrePreferences.v1';

interface PersistedPreferences {
  genres: GenreId[];
  skipped: boolean;
  completedOnboarding: boolean;
}

interface GenrePreferencesState extends PersistedPreferences {
  hydrated: boolean;
  hydrate: () => void;
  toggleGenre: (id: GenreId) => void;
  setGenres: (genres: readonly string[]) => void;
  skipOnboarding: () => void;
  completeOnboarding: () => void;
  discoveryGenresQuery: () => string | undefined;
}

function readStorage(): PersistedPreferences {
  if (typeof window === 'undefined') {
    return { genres: [], skipped: false, completedOnboarding: false };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { genres: [], skipped: false, completedOnboarding: false };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedPreferences>;
    return {
      genres: normalizeGenreIds(parsed.genres ?? []),
      skipped: Boolean(parsed.skipped),
      completedOnboarding: Boolean(parsed.completedOnboarding),
    };
  } catch {
    return { genres: [], skipped: false, completedOnboarding: false };
  }
}

function writeStorage(state: PersistedPreferences): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      genres: state.genres,
      skipped: state.skipped,
      completedOnboarding: state.completedOnboarding,
    }),
  );
}

export const useGenrePreferencesStore = create<GenrePreferencesState>(
  (set, get) => ({
    genres: [],
    skipped: false,
    completedOnboarding: false,
    hydrated: false,

    hydrate() {
      const stored = readStorage();
      set({ ...stored, hydrated: true });
    },

    toggleGenre(id) {
      const current = get().genres;
      const next = current.includes(id)
        ? current.filter((genre) => genre !== id)
        : [...current, id];
      const patch = { genres: next, skipped: false };
      writeStorage({
        ...get(),
        ...patch,
      });
      set(patch);
    },

    setGenres(genres) {
      const next = normalizeGenreIds(genres);
      const patch = { genres: next, skipped: false };
      writeStorage({
        ...get(),
        ...patch,
      });
      set(patch);
    },

    skipOnboarding() {
      const patch = {
        skipped: true,
        completedOnboarding: true,
      };
      writeStorage({
        ...get(),
        ...patch,
      });
      set(patch);
    },

    completeOnboarding() {
      const patch = {
        skipped: false,
        completedOnboarding: true,
      };
      writeStorage({
        ...get(),
        ...patch,
      });
      set(patch);
    },

    discoveryGenresQuery() {
      const { genres } = get();
      if (genres.length === 0) {
        return undefined;
      }
      return genresToDiscoveryQuery(genres);
    },
  }),
);
