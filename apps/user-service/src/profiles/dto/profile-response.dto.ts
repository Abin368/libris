/**
 * The public representation of a profile. Built field by field (see
 * `toProfileResponse`) so database columns added later are never exposed by
 * accident.
 */
export interface ProfileResponse {
  /** The user's ID (the Auth Service's user ID). */
  id: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  /** Canonical genre preference IDs; empty when unset. */
  preferredGenres: string[];
  createdAt: Date;
  updatedAt: Date;
}

export function toProfileResponse(profile: ProfileResponse): ProfileResponse {
  return {
    id: profile.id,
    displayName: profile.displayName,
    bio: profile.bio,
    avatarUrl: profile.avatarUrl,
    preferredGenres: [...profile.preferredGenres],
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}
