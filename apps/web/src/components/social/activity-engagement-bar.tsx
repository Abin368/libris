'use client';

import { Heart, MessageCircle } from 'lucide-react';

import { InlineMessage } from '@/components/friends/compact-button';
import { useToggleActivityLike } from '@/hooks/use-activity-engagement';
import {
  formatCommentCount,
  formatLikeCount,
  type ActivityEngagement,
} from '@/lib/social';

type ActivityEngagementBarProps = {
  activityId: string;
  engagement: ActivityEngagement;
  commentsOpen: boolean;
  commentsPanelId: string;
  onToggleComments: () => void;
};

const actionClasses =
  'inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none sm:min-h-8';

export function ActivityEngagementBar({
  activityId,
  engagement,
  commentsOpen,
  commentsPanelId,
  onToggleComments,
}: ActivityEngagementBarProps) {
  const toggleLike = useToggleActivityLike(activityId);
  const { likeCount, commentCount, likedByViewer, canInteract } = engagement;

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1">
        {canInteract ? (
          <button
            type="button"
            aria-pressed={likedByViewer}
            aria-label={likedByViewer ? 'Unlike activity' : 'Like activity'}
            disabled={toggleLike.isPending}
            onClick={() => toggleLike.mutate({ like: !likedByViewer })}
            className={`${actionClasses} ${
              likedByViewer
                ? 'text-accent hover:bg-accent/10'
                : 'text-secondary hover:bg-ink/5 hover:text-ink'
            }`}
          >
            <Heart
              aria-hidden
              className="h-4 w-4"
              fill={likedByViewer ? 'currentColor' : 'none'}
            />
            <span>{formatLikeCount(likeCount)}</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-sm text-muted">
            <Heart aria-hidden className="h-4 w-4" />
            {formatLikeCount(likeCount)}
          </span>
        )}

        <button
          type="button"
          aria-expanded={commentsOpen}
          aria-controls={commentsPanelId}
          onClick={onToggleComments}
          className={`${actionClasses} ${
            commentsOpen
              ? 'text-ink hover:bg-ink/5'
              : 'text-secondary hover:bg-ink/5 hover:text-ink'
          }`}
        >
          <MessageCircle aria-hidden className="h-4 w-4" />
          <span>{formatCommentCount(commentCount)}</span>
        </button>
      </div>
      {toggleLike.isError ? (
        <InlineMessage tone="error">
          {toggleLike.error.status === 404
            ? 'This activity is no longer available.'
            : 'Could not update your like. Try again.'}
        </InlineMessage>
      ) : null}
    </div>
  );
}
