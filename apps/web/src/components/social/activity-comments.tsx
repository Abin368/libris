'use client';

import Link from 'next/link';
import { useState } from 'react';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { CompactButton } from '@/components/friends/compact-button';
import { ListState } from '@/components/friends/list-pager';
import { CommentForm } from '@/components/social/comment-form';
import { ReaderAvatar } from '@/components/social/reader-avatar';
import {
  useActivityComments,
  useAddActivityComment,
  useDeleteActivityComment,
  useEditActivityComment,
} from '@/hooks/use-activity-engagement';
import {
  displayActorName,
  engagementErrorMessage,
  formatActivityDate,
  type ActivityComment,
} from '@/lib/social';

type ActivityCommentsProps = {
  id: string;
  activityId: string;
  canInteract: boolean;
};

export function ActivityComments({
  id,
  activityId,
  canInteract,
}: ActivityCommentsProps) {
  const commentsQuery = useActivityComments(activityId);
  const addComment = useAddActivityComment(activityId);
  const deleteComment = useDeleteActivityComment(activityId);
  const [pendingDelete, setPendingDelete] = useState<ActivityComment | null>(
    null,
  );

  const comments = commentsQuery.data?.pages.flatMap((page) => page.items) ?? [];

  async function confirmDelete() {
    if (!pendingDelete) {
      return;
    }
    try {
      await deleteComment.mutateAsync(pendingDelete.id);
      setPendingDelete(null);
    } catch {
      // Error is shown inside the dialog.
    }
  }

  return (
    <section
      id={id}
      aria-label="Comments"
      className="space-y-3 rounded-xl border border-border bg-surface/60 p-3"
    >
      <ListState
        loading={commentsQuery.isLoading}
        error={commentsQuery.isError}
        empty={commentsQuery.isSuccess && comments.length === 0}
        loadingLabel="Loading comments…"
        errorLabel={engagementErrorMessage(commentsQuery.error?.status)}
        emptyLabel="No comments yet."
        onRetry={() => void commentsQuery.refetch()}
      />

      {comments.length > 0 ? (
        <ul className="space-y-3">
          {comments.map((comment) => (
            <CommentRow
              key={comment.id}
              activityId={activityId}
              comment={comment}
              onDelete={() => {
                deleteComment.reset();
                setPendingDelete(comment);
              }}
            />
          ))}
        </ul>
      ) : null}

      {commentsQuery.hasNextPage ? (
        <CompactButton
          disabled={commentsQuery.isFetchingNextPage}
          onClick={() => void commentsQuery.fetchNextPage()}
        >
          {commentsQuery.isFetchingNextPage ? 'Loading…' : 'Show more comments'}
        </CompactButton>
      ) : null}

      {canInteract && !commentsQuery.isError ? (
        <CommentForm
          label="Write a comment"
          submitLabel="Post"
          pending={addComment.isPending}
          error={
            addComment.isError
              ? engagementErrorMessage(addComment.error.status)
              : null
          }
          onSubmit={(body) => addComment.mutateAsync(body)}
        />
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete comment?"
        description="This comment will be removed for everyone."
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        pending={deleteComment.isPending}
        error={
          deleteComment.isError
            ? engagementErrorMessage(deleteComment.error.status)
            : null
        }
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  );
}

function CommentRow({
  activityId,
  comment,
  onDelete,
}: {
  activityId: string;
  comment: ActivityComment;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const editComment = useEditActivityComment(activityId);
  const authorName = displayActorName(comment.author.displayName);

  return (
    <li className="flex gap-2.5">
      <ReaderAvatar profile={comment.author} size="sm" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
          <Link
            href={`/users/${comment.author.id}`}
            className="font-medium text-ink underline-offset-2 hover:underline"
          >
            {authorName}
          </Link>
          <time className="text-muted" dateTime={comment.createdAt}>
            {formatActivityDate(comment.createdAt)}
          </time>
          {comment.editedAt ? <span className="text-muted">(edited)</span> : null}
        </div>

        {editing ? (
          <CommentForm
            label="Edit comment"
            submitLabel="Save"
            initialValue={comment.body}
            autoFocus
            pending={editComment.isPending}
            error={
              editComment.isError
                ? engagementErrorMessage(editComment.error.status)
                : null
            }
            onSubmit={async (body) => {
              await editComment.mutateAsync({ commentId: comment.id, body });
              setEditing(false);
            }}
            onCancel={() => {
              editComment.reset();
              setEditing(false);
            }}
          />
        ) : (
          <p className="whitespace-pre-wrap break-words text-sm text-ink/85">
            {comment.body}
          </p>
        )}

        {!editing && (comment.canEdit || comment.canDelete) ? (
          <div className="flex gap-3 text-xs">
            {comment.canEdit ? (
              <button
                type="button"
                className="text-secondary underline-offset-2 hover:text-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                onClick={() => setEditing(true)}
                aria-label={`Edit comment by ${authorName}`}
              >
                Edit
              </button>
            ) : null}
            {comment.canDelete ? (
              <button
                type="button"
                className="text-secondary underline-offset-2 hover:text-red-300 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                onClick={onDelete}
                aria-label={`Delete comment by ${authorName}`}
              >
                Delete
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
