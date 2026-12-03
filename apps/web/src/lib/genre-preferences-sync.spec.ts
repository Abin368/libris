import { describe, expect, it } from 'vitest';

import { mergeGenrePreferencesFromServer } from '@/lib/genre-preferences-sync';

describe('mergeGenrePreferencesFromServer', () => {
  it('prefers non-empty server genres and marks onboarding complete', () => {
    const result = mergeGenrePreferencesFromServer(
      { genres: ['romance'], skipped: false, completedOnboarding: false },
      ['fantasy', 'science-fiction'],
    );
    expect(result).toEqual({
      genres: ['fantasy', 'science-fiction'],
      completedOnboarding: true,
      migrateLocalToServer: false,
    });
  });

  it('keeps local genres and flags one-time migration when server is empty', () => {
    const result = mergeGenrePreferencesFromServer(
      { genres: ['mystery'], skipped: false, completedOnboarding: true },
      [],
    );
    expect(result).toEqual({
      genres: ['mystery'],
      completedOnboarding: true,
      migrateLocalToServer: true,
    });
  });

  it('leaves state unchanged when both server and local are empty', () => {
    const result = mergeGenrePreferencesFromServer(
      { genres: [], skipped: false, completedOnboarding: false },
      [],
    );
    expect(result).toEqual({
      genres: [],
      completedOnboarding: false,
      migrateLocalToServer: false,
    });
  });
});