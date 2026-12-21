'use client';

import { useEffect, useState } from 'react';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { useBlockUser, useUnfriend } from '@/hooks/use-friends';
import { friendshipErrorMessage } from '@/lib/friends';
import { displayActorName } from '@/lib/social';

interface TargetReader {
  id: string;
  displayName: string | null;
}

interface DialogProps {
  target: TargetReader | null;
  onClose: () => void;
  onDone?: (target: TargetReader) => void;
}

export function BlockReaderDialog({ target, onClose, onDone }: DialogProps) {
  const block = useBlockUser();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [target?.id]);

  const name = displayActorName(target?.displayName);

  return (
    <ConfirmDialog
      open={target !== null}
      title={`Block ${name}?`}
      description="They will be removed from your friends, pending requests and follows. You will no longer see each other's profiles or activity. You can unblock later from Friends › Blocked."
      confirmLabel="Block"
      pendingLabel="Blocking…"
      destructive
      pending={block.isPending}
      error={error}
      onCancel={onClose}
      onConfirm={async () => {
        if (!target || block.isPending) {
          return;
        }
        setError(null);
        try {
          await block.mutateAsync(target.id);
        } catch (err) {
          setError(friendshipErrorMessage(err, 'Could not block this reader.'));
          return;
        }
        onClose();
        onDone?.(target);
      }}
    />
  );
}

export function UnfriendDialog({ target, onClose, onDone }: DialogProps) {
  const unfriend = useUnfriend();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [target?.id]);

  const name = displayActorName(target?.displayName);

  return (
    <ConfirmDialog
      open={target !== null}
      title={`Remove ${name} as a friend?`}
      description="You can send a new friend request later. Follows are not affected."
      confirmLabel="Unfriend"
      pendingLabel="Removing…"
      destructive
      pending={unfriend.isPending}
      error={error}
      onCancel={onClose}
      onConfirm={async () => {
        if (!target || unfriend.isPending) {
          return;
        }
        setError(null);
        try {
          await unfriend.mutateAsync(target.id);
        } catch (err) {
          setError(friendshipErrorMessage(err, 'Could not remove this friend.'));
          return;
        }
        onClose();
        onDone?.(target);
      }}
    />
  );
}
