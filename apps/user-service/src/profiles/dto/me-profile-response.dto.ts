import { formatLibrisId } from '../libris-id.js';

/**
 * Authenticated user's own profile, including private preferences.
 * Explicit allowlist — never return raw Prisma rows.
 */
export interface MeProfileResponse {
  id: string;
  /** Public Libris identity in `LB-XXXXXXXX` display form. */
  librisId: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  preferredGenres: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface MeProfileSource {
  id: string;
  librisId: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  preferredGenres: string[];
  createdAt: Date;
  updatedAt: Date;
}

export function toMeProfileResponse(profile: MeProfileSource): MeProfileResponse {
  return {
    id: profile.id,
    librisId: formatLibrisId(profile.librisId),
    displayName: profile.displayName,
    bio: profile.bio,
    avatarUrl: profile.avatarUrl,
    preferredGenres: [...profile.preferredGenres],
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}
