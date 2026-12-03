'use client';

import { useState } from 'react';

import {
  isFollowingUser,
  useFollowUser,
  useMyFollowing,
  useUnfollowUser,
} from '@/hooks/use-social';
import { ApiError } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

type FollowButtonProps = {
  userId: string;
};

export function FollowButton({ userId }: FollowButtonProps) {
  const selfId = useAuthStore((state) => state.userId);
  const myFollowingQuery = useMyFollowing();
  const follow = useFollowUser(userId);
  const unfollow = useUnfollowUser(userId);
  const [message, setMessage] = useState<string | null>(null);

  if (selfId === userId) {
    return null;
  }

  const following = isFollowingUser(myFollowingQuery.data, userId);
  const busy = follow.isPending || unfollow.isPending;

  async function onFollow() {
    setMessage(null);
    try {
      await follow.mutateAsync(userId);
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : 'Could not follow user',
      );
    }
  }

  async function onUnfollow() {
    setMessage(null);
    try {
      await unfollow.mutateAsync(userId);
    } catch (error) {
      setMessage(
        error instanceof ApiError ? error.message : 'Could not unfollow user',
      );
    }
  }

  return (
    <div className="space-y-1">
      {following ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onUnfollow()}
          className="group rounded-md border border-ink/15 px-3 py-1.5 text-sm text-ink/80 transition hover:border-ink/30 disabled:opacity-50"
        >
          <span className="group-hover:hidden">Following</span>
          <span className="hidden group-hover:inline">Unfollow</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={busy || myFollowingQuery.isLoading}
          onClick={() => void onFollow()}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-canvas transition hover:opacity-90 disabled:opacity-50"
        >
          Follow
        </button>
      )}
      {message ? (
        <p className="text-xs text-ink/60" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}