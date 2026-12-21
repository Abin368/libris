import { ApiError } from '@/lib/api-client';
import type { UpdateProfileInput } from '@/lib/recommendations';
import type { ProfileResponse } from '@/lib/types';

/** Mirrors the user-service `PATCH /profiles/me` validation limits. */
export const DISPLAY_NAME_MAX_LENGTH = 100;
export const BIO_MAX_LENGTH = 500;

export type ProfileDraft = {
  displayName: string;
  bio: string;
};

export function draftFromProfile(profile: ProfileResponse): ProfileDraft {
  return {
    displayName: profile.displayName ?? '',
    bio: profile.bio ?? '',
  };
}

/**
 * Only changed fields are sent. An empty bio clears it; display name can
 * never be blank, so a blank draft is reported as invalid instead.
 */
export function profileChanges(
  profile: ProfileResponse,
  draft: ProfileDraft,
): UpdateProfileInput {
  const changes: UpdateProfileInput = {};
  const displayName = draft.displayName.trim();
  if (displayName !== (profile.displayName ?? '')) {
    changes.displayName = displayName;
  }
  const bio = draft.bio.trim();
  if (bio !== (profile.bio ?? '')) {
    changes.bio = bio.length > 0 ? bio : null;
  }
  return changes;
}

export function profileDraftError(draft: ProfileDraft): string | null {
  const displayName = draft.displayName.trim();
  if (displayName.length === 0) {
    return 'Display name cannot be empty.';
  }
  if (displayName.length > DISPLAY_NAME_MAX_LENGTH) {
    return `Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`;
  }
  if (draft.bio.trim().length > BIO_MAX_LENGTH) {
    return `Bio must be ${BIO_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

export function profileErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 400:
        return 'Please check your display name and bio.';
      case 401:
        return 'Your session has expired. Sign in again.';
      case 429:
        return 'Too many updates. Try again shortly.';
    }
  }
  return 'Could not save your profile. Try again.';
}
