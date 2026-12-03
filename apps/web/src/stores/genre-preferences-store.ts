'use client';

/**
 * Genre preferences: localStorage for cache/offline UX with server sync via
 * User Service `preferredGenres` on GET/PATCH /api/users/me.
 */

import { create } from 'zustand';

import { api } from '@/lib/api-client';
import {
  mergeGenrePreferencesFromServer,
  type LocalGenrePreferences,
} from '@/lib/genre-preferences-sync';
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
  syncPreferencesFromServer: () => Promise<void>;
  persistPreferencesToServer: (genres: GenreId[]) => Promise<void>;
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

function logPersistError(error: unknown): void {
  console.error('[genre-preferences] failed to sync to server', error);
}

export async function persistPreferencesToServer(
  genres: GenreId[],
): Promise<void> {
  await api.updateProfile({ preferredGenres: [...genres] });
}

export async function syncPreferencesFromServer(): Promise<void> {
  await useGenrePreferencesStore.getState().syncPreferencesFromServer();
}

function fireAndForgetPersist(genres: GenreId[]): void {
  void persistPreferencesToServer(genres).catch(logPersistError);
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

    async persistPreferencesToServer(genres) {
      await persistPreferencesToServer(genres);
    },

    async syncPreferencesFromServer() {
      try {
        const profile = await api.getProfile();
        const local: LocalGenrePreferences = {
          genres: get().genres,
          skipped: get().skipped,
          completedOnboarding: get().completedOnboarding,
        };
        const merged = mergeGenrePreferencesFromServer(
          local,
          profile.preferredGenres,
        );
        const patch: PersistedPreferences = {
          genres: merged.genres,
          skipped: get().skipped,
          completedOnboarding: merged.completedOnboarding,
        };
        writeStorage(patch);
        set(patch);

        if (merged.migrateLocalToServer && merged.genres.length > 0) {
          await persistPreferencesToServer(merged.genres);
        }
      } catch (error) {
        console.error('[genre-preferences] failed to sync from server', error);
      }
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
      fireAndForgetPersist(next);
    },

    setGenres(genres) {
      const next = normalizeGenreIds(genres);
      const patch = { genres: next, skipped: false };
      writeStorage({
        ...get(),
        ...patch,
      });
      set(patch);
      fireAndForgetPersist(next);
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