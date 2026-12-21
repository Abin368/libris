'use client';

import { Pencil } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

import { CompactButton, InlineMessage } from '@/components/friends/compact-button';
import { LibrisIdCopy } from '@/components/profile/libris-id-copy';
import { ProfileEditForm } from '@/components/profile/profile-edit-form';
import { SiteHeader } from '@/components/site-header';
import { useFriends } from '@/hooks/use-friends';
import { useMyProfile, useUpdateMyProfile } from '@/hooks/use-profile';
import { useMyFollowCounts } from '@/hooks/use-social';
import { formatLibrisId } from '@/lib/friends';
import { profileErrorMessage } from '@/lib/profile';
import type { UpdateProfileInput } from '@/lib/recommendations';
import { actorInitials, displayActorName } from '@/lib/social';

function StatLink({
  href,
  value,
  label,
}: {
  href: string;
  value: number | undefined;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-lg border border-border px-4 py-3 transition hover:border-accent/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span className="block font-display text-2xl text-ink">
        {value ?? '—'}
      </span>
      <span className="text-sm text-secondary">{label}</span>
    </Link>
  );
}

export default function MyProfilePage() {
  const profileQuery = useMyProfile();
  const countsQuery = useMyFollowCounts();
  const friendsQuery = useFriends({ limit: 1, offset: 0 });
  const updateProfile = useUpdateMyProfile();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  const profile = profileQuery.data;
  const librisId = formatLibrisId(profile?.librisId);
  const displayName = displayActorName(profile?.displayName);

  async function save(changes: UpdateProfileInput) {
    await updateProfile.mutateAsync(changes);
    setEditing(false);
    setSaved(true);
  }

  function startEditing() {
    updateProfile.reset();
    setSaved(false);
    setEditing(true);
  }

  return (
    <main className="page-shell-wide">
      <SiteHeader greeting="Your reader profile" />

      <section className="w-full max-w-3xl space-y-8">
        {profileQuery.isLoading ? (
          <p className="text-sm text-secondary" role="status">
            Loading your profile…
          </p>
        ) : null}

        {profileQuery.isError ? (
          <div className="surface-panel space-y-3" role="alert">
            <p className="text-sm text-secondary">Could not load your profile.</p>
            <CompactButton onClick={() => void profileQuery.refetch()}>
              Retry
            </CompactButton>
          </div>
        ) : null}

        {profile ? (
          <>
            <div className="flex flex-wrap items-start gap-6">
              {profile.avatarUrl ? (
                <div className="relative h-24 w-24 overflow-hidden rounded-full border border-border">
                  <Image
                    src={profile.avatarUrl}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="96px"
                  />
                </div>
              ) : (
                <p
                  className="flex h-24 w-24 items-center justify-center rounded-full border border-border bg-elevated font-display text-2xl text-accent"
                  aria-hidden
                >
                  {actorInitials(profile.displayName)}
                </p>
              )}
              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="font-display text-4xl text-ink">{displayName}</h1>
                  {!editing ? (
                    <CompactButton onClick={startEditing}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      Edit profile
                    </CompactButton>
                  ) : null}
                </div>
                {librisId ? <LibrisIdCopy librisId={librisId} /> : null}
                <p className="text-xs text-muted">
                  Share your Libris ID so friends can find you on the Friends page.
                </p>
                {profile.bio ? (
                  <p className="max-w-xl text-sm leading-relaxed text-ink/80">
                    {profile.bio}
                  </p>
                ) : (
                  <p className="text-sm text-muted">No bio yet.</p>
                )}
                {saved ? (
                  <InlineMessage tone="success">Profile saved.</InlineMessage>
                ) : null}
              </div>
            </div>

            {editing ? (
              <ProfileEditForm
                profile={profile}
                pending={updateProfile.isPending}
                error={
                  updateProfile.isError
                    ? profileErrorMessage(updateProfile.error)
                    : null
                }
                onSave={save}
                onCancel={() => setEditing(false)}
              />
            ) : null}

            <nav aria-label="Your connections" className="grid grid-cols-3 gap-3">
              <StatLink
                href="/friends"
                value={friendsQuery.data?.total}
                label="Friends"
              />
              <StatLink
                href={`/users/${encodeURIComponent(profile.id)}/followers`}
                value={countsQuery.data?.followers}
                label="Followers"
              />
              <StatLink
                href={`/users/${encodeURIComponent(profile.id)}/following`}
                value={countsQuery.data?.following}
                label="Following"
              />
            </nav>

            <Link
              href={`/users/${encodeURIComponent(profile.id)}`}
              className="nav-link inline-block text-sm"
            >
              View your public profile and activity
            </Link>
          </>
        ) : null}
      </section>
    </main>
  );
}
