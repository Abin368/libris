import type { GenreId } from '@/lib/genres';
import { normalizeGenreIds } from '@/lib/genres';

export interface LocalGenrePreferences {
  genres: GenreId[];
  skipped: boolean;
  completedOnboarding: boolean;
}

export interface MergeGenrePreferencesResult {
  genres: GenreId[];
  completedOnboarding: boolean;
  migrateLocalToServer: boolean;
}

/**
 * Merge rule after GET /api/users/me:
 * - Server non-empty → server is source of truth; mark onboarding complete.
 * - Server empty + local genres → keep local; one-time PATCH migration.
 * - Both empty → unchanged.
 */
export function mergeGenrePreferencesFromServer(
  local: LocalGenrePreferences,
  serverPreferredGenres: string[],
): MergeGenrePreferencesResult {
  const serverGenres = normalizeGenreIds(serverPreferredGenres);

  if (serverGenres.length > 0) {
    return {
      genres: serverGenres,
      completedOnboarding: true,
      migrateLocalToServer: false,
    };
  }

  if (local.genres.length > 0) {
    return {
      genres: local.genres,
      completedOnboarding: local.completedOnboarding,
      migrateLocalToServer: true,
    };
  }

  return {
    genres: local.genres,
    completedOnboarding: local.completedOnboarding,
    migrateLocalToServer: false,
  };
}