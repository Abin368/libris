'use client';

import { useId, useState, type FormEvent } from 'react';

import { CompactButton, InlineMessage } from '@/components/friends/compact-button';
import {
  BIO_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  draftFromProfile,
  profileChanges,
  profileDraftError,
  type ProfileDraft,
} from '@/lib/profile';
import type { UpdateProfileInput } from '@/lib/recommendations';
import type { ProfileResponse } from '@/lib/types';

type ProfileEditFormProps = {
  profile: ProfileResponse;
  pending: boolean;
  error: string | null;
  onSave: (changes: UpdateProfileInput) => Promise<unknown>;
  onCancel: () => void;
};

export function ProfileEditForm({
  profile,
  pending,
  error,
  onSave,
  onCancel,
}: ProfileEditFormProps) {
  const nameId = useId();
  const bioId = useId();
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFromProfile(profile));
  const validationError = profileDraftError(draft);
  const changes = profileChanges(profile, draft);
  const hasChanges = Object.keys(changes).length > 0;
  const canSubmit = !validationError && hasChanges && !pending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    try {
      await onSave(changes);
    } catch {
      // The page shows the error; keep the draft so the reader can retry.
    }
  }

  return (
    <form
      className="surface-panel space-y-4"
      aria-label="Edit profile"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <div className="space-y-1.5">
        <label htmlFor={nameId} className="text-sm font-medium text-ink">
          Display name
        </label>
        <input
          id={nameId}
          value={draft.displayName}
          onChange={(event) =>
            setDraft((prev) => ({ ...prev, displayName: event.target.value }))
          }
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          disabled={pending}
          autoComplete="nickname"
          className="input-field"
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor={bioId} className="text-sm font-medium text-ink">
          Bio
        </label>
        <textarea
          id={bioId}
          value={draft.bio}
          onChange={(event) =>
            setDraft((prev) => ({ ...prev, bio: event.target.value }))
          }
          maxLength={BIO_MAX_LENGTH}
          rows={4}
          disabled={pending}
          placeholder="A line or two about what you love to read."
          className="input-field resize-y text-sm leading-relaxed"
        />
        <p className="text-xs text-muted">
          {draft.bio.trim().length}/{BIO_MAX_LENGTH}
        </p>
      </div>
      {validationError ? (
        <InlineMessage tone="error">{validationError}</InlineMessage>
      ) : null}
      {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <CompactButton onClick={onCancel} disabled={pending}>
          Cancel
        </CompactButton>
        <CompactButton type="submit" variant="primary" disabled={!canSubmit}>
          {pending ? 'Saving…' : 'Save profile'}
        </CompactButton>
      </div>
    </form>
  );
}
