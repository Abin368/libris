'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

import { ProfileFriendshipActions } from '@/components/friends/profile-friendship-actions';
import { ActivityCard } from '@/components/social/activity-card';
import { FollowButton } from '@/components/social/follow-button';
import { SiteHeader } from '@/components/site-header';
import {
  useFollowers,
  useFollowing,
  useMyFollowCounts,
  useUserActivities,
  useUserProfile,
} from '@/hooks/use-social';
import { formatLibrisId, isNotFoundError } from '@/lib/friends';
import {
  actorInitials,
  displayActorName,
  type ActivityItem,
} from '@/lib/social';
import { useAuthStore } from '@/stores/auth-store';

const ACTIVITY_PAGE = 8;

function retryUnlessNotFound(failureCount: number, error: unknown): boolean {
  return !isNotFoundError(error) && failureCount < 1;
}

export default function UserProfilePage() {
  const params = useParams<{ userId: string }>();
  const userId = decodeURIComponent(params.userId);
  const selfId = useAuthStore((state) => state.userId);
  const isSelf = selfId === userId;

  const profileQuery = useUserProfile(userId, { retry: retryUnlessNotFound });
  // Social content is only requested once the profile is visible, so a
  // blocked or missing reader never triggers activity / follower lookups.
  const profileVisible = profileQuery.isSuccess;
  const myCountsQuery = useMyFollowCounts({ enabled: isSelf });
  const followersQuery = useFollowers(
    userId,
    { limit: 1, offset: 0 },
    { enabled: profileVisible, retry: retryUnlessNotFound },
  );
  const followingQuery = useFollowing(
    userId,
    { limit: 1, offset: 0 },
    { enabled: profileVisible, retry: retryUnlessNotFound },
  );
  const [activityOffset, setActivityOffset] = useState(0);
  const activityParams = useMemo(
    () => ({ limit: ACTIVITY_PAGE, offset: activityOffset }),
    [activityOffset],
  );
  const activitiesQuery = useUserActivities(userId, activityParams, {
    enabled: profileVisible,
    retry: retryUnlessNotFound,
  });
  const unavailable =
    isNotFoundError(profileQuery.error) ||
    isNotFoundError(activitiesQuery.error) ||
    isNotFoundError(followersQuery.error);
  const [activityItems, setActivityItems] = useState<ActivityItem[]>([]);

  useEffect(() => {
    if (!activitiesQuery.data) {
      return;
    }
    setActivityItems((prev) => {
      if (activityOffset === 0) {
        return activitiesQuery.data.items;
      }
      const seen = new Set(prev.map((row) => row.id));
      const next = activitiesQuery.data.items.filter((row) => !seen.has(row.id));
      return [...prev, ...next];
    });
  }, [activitiesQuery.data, activityOffset]);

  const followerTotal = isSelf
    ? (myCountsQuery.data?.followers ?? followersQuery.data?.total)
    : followersQuery.data?.total;
  const followingTotal = isSelf
    ? (myCountsQuery.data?.following ?? followingQuery.data?.total)
    : followingQuery.data?.total;

  const profile = unavailable ? undefined : profileQuery.data;
  const displayName = displayActorName(profile?.displayName);
  const librisId = formatLibrisId(profile?.librisId);

  if (unavailable) {
    return (
      <main className="page-shell-wide">
        <SiteHeader />
        <section className="w-full max-w-3xl">
          <div className="surface-panel space-y-3" role="status">
            <h1 className="font-display text-2xl text-ink">
              Profile unavailable
            </h1>
            <p className="text-sm text-secondary">
              This reader doesn’t exist or isn’t visible to you.
            </p>
            <div className="flex flex-wrap gap-4 text-sm">
              <Link
                href="/friends?tab=find"
                className="text-accent underline-offset-4 hover:underline"
              >
                Find readers
              </Link>
              <Link
                href="/friends?tab=blocked"
                className="text-secondary underline-offset-4 hover:text-ink hover:underline"
              >
                Manage blocked readers
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="page-shell-wide">
      <SiteHeader />

      <section className="w-full max-w-3xl space-y-8">
        {profileQuery.isLoading ? (
          <p className="text-sm text-ink/60">Loading profile…</p>
        ) : null}

        {profileQuery.isError ? (
          <div className="space-y-2 text-sm text-ink/70">
            <p>Could not load this profile.</p>
            <button
              type="button"
              className="rounded-md border border-ink/15 px-3 py-1.5"
              onClick={() => void profileQuery.refetch()}
            >
              Retry
            </button>
          </div>
        ) : null}

        {profile ? (
          <div className="flex flex-wrap items-start gap-6">
            {profile.avatarUrl ? (
              <div className="relative h-20 w-20 overflow-hidden rounded-full border border-ink/10">
                <Image
                  src={profile.avatarUrl}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="80px"
                />
              </div>
            ) : (
              <p
                className="flex h-20 w-20 items-center justify-center rounded-full border border-ink/10 bg-mist font-medium text-ink/70"
                aria-hidden
              >
                {actorInitials(profile.displayName)}
              </p>
            )}
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="font-display text-3xl text-ink">{displayName}</h1>
                <div className="flex flex-wrap items-start gap-2">
                  <FollowButton userId={userId} />
                  <ProfileFriendshipActions
                    userId={userId}
                    librisId={librisId}
                    displayName={profile.displayName}
                  />
                </div>
              </div>
              {profile.bio ? (
                <p className="max-w-xl text-sm leading-relaxed text-ink/75">
                  {profile.bio}
                </p>
              ) : null}
              {librisId ? (
                <p className="text-sm text-ink/55">
                  Libris ID{' '}
                  <span className="font-mono text-ink/80">{librisId}</span>
                </p>
              ) : null}
              <div className="flex flex-wrap gap-4 text-sm">
                <Link
                  href={`/users/${userId}/followers`}
                  className="text-ink/70 underline-offset-2 hover:underline"
                >
                  <span className="font-medium text-ink">
                    {followerTotal ?? '—'}
                  </span>{' '}
                  followers
                </Link>
                <Link
                  href={`/users/${userId}/following`}
                  className="text-ink/70 underline-offset-2 hover:underline"
                >
                  <span className="font-medium text-ink">
                    {followingTotal ?? '—'}
                  </span>{' '}
                  following
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        <div className="space-y-4">
          <h2 className="font-display text-2xl text-ink">Recent activity</h2>

          {activitiesQuery.isLoading ? (
            <p className="text-sm text-ink/60">Loading activity…</p>
          ) : null}

          {activitiesQuery.isError ? (
            <div className="space-y-2 text-sm text-ink/70">
              <p>Could not load activity.</p>
              <button
                type="button"
                className="rounded-md border border-ink/15 px-3 py-1.5"
                onClick={() => void activitiesQuery.refetch()}
              >
                Retry
              </button>
            </div>
          ) : null}

          {activitiesQuery.isSuccess && activityItems.length === 0 ? (
            <p className="text-sm text-ink/60">No public activity yet.</p>
          ) : null}

          <div>
            {activityItems.map((item) => (
              <ActivityCard key={item.id} item={item} />
            ))}
          </div>

          {activityItems.length < (activitiesQuery.data?.total ?? 0) ? (
            <button
              type="button"
              className="rounded-md border border-ink/15 px-3 py-1.5 text-sm"
              onClick={() => setActivityOffset((value) => value + ACTIVITY_PAGE)}
            >
              Load more activity
            </button>
          ) : null}
        </div>
      </section>
    </main>
  );
}