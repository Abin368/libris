'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import { FollowList } from '@/components/social/follow-list';
import { SiteHeader } from '@/components/site-header';
import { useUserProfile } from '@/hooks/use-social';
import { displayActorName } from '@/lib/social';

export default function UserFollowersPage() {
  const params = useParams<{ userId: string }>();
  const userId = decodeURIComponent(params.userId);
  const profileQuery = useUserProfile(userId);
  const name = displayActorName(profileQuery.data?.displayName);

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 sm:px-6">
      <SiteHeader />

      <section className="mt-10 space-y-6">
        <div>
          <Link
            href={`/users/${userId}`}
            className="text-sm text-ink/60 underline-offset-2 hover:underline"
          >
            ← Back to profile
          </Link>
          <h1 className="mt-3 font-display text-3xl text-ink">
            {profileQuery.isLoading ? 'Followers' : `${name}’s followers`}
          </h1>
        </div>

        <FollowList userId={userId} mode="followers" />
      </section>
    </main>
  );
}