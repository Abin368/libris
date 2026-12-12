import { formatLibrisId } from '../libris-id.js';

/**
 * Explicit allowlist of fields other authenticated Libris users may see.
 * Built field-by-field so new database columns are never exposed by accident.
 */
export interface PublicProfileResponse {
  /**
   * Internal Auth user UUID for authenticated app linking only.
   * Not the user's public Libris identity — use `librisId` for that.
   */
  id: string;
  /** Public Libris identity in `LB-XXXXXXXX` display form. */
  librisId: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
}

export interface PublicProfileSource {
  id: string;
  librisId: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
}

export function toPublicProfileResponse(
  profile: PublicProfileSource,
): PublicProfileResponse {
  return {
    id: profile.id,
    librisId: formatLibrisId(profile.librisId),
    displayName: profile.displayName,
    bio: profile.bio,
    avatarUrl: profile.avatarUrl,
  };
}
