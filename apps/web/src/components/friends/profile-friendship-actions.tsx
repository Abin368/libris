'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { FriendshipAction } from '@/components/friends/friendship-action';
import {
  BlockReaderDialog,
  UnfriendDialog,
} from '@/components/friends/friendship-dialogs';
import { OverflowMenu, type OverflowMenuItem } from '@/components/overflow-menu';
import { useRelationship } from '@/hooks/use-friends';
import { displayActorName } from '@/lib/social';
import { useAuthStore } from '@/stores/auth-store';

interface ProfileFriendshipActionsProps {
  userId: string;
  librisId: string | null;
  displayName: string | null;
}

export function ProfileFriendshipActions({
  userId,
  librisId,
  displayName,
}: ProfileFriendshipActionsProps) {
  const router = useRouter();
  const selfId = useAuthStore((state) => state.userId);
  const isSelf = selfId === userId;
  const relationshipQuery = useRelationship(
    isSelf ? undefined : userId,
    librisId,
  );
  const [dialog, setDialog] = useState<'unfriend' | 'block' | null>(null);

  if (isSelf) {
    return null;
  }

  const name = displayActorName(displayName);
  const relationship = relationshipQuery.data ?? null;
  const target = { id: userId, displayName };

  const menuItems: OverflowMenuItem[] = [];
  if (relationship === 'friends') {
    menuItems.push({
      id: 'unfriend',
      label: 'Unfriend',
      onSelect: () => setDialog('unfriend'),
    });
  }
  menuItems.push({
    id: 'block',
    label: 'Block',
    onSelect: () => setDialog('block'),
  });

  return (
    <div className="flex items-start gap-2">
      {relationshipQuery.isLoading ? (
        <span
          className="inline-flex min-h-8 items-center rounded-md border border-border px-3 text-xs text-muted"
          role="status"
        >
          Checking…
        </span>
      ) : relationship !== null ? (
        <FriendshipAction
          userId={userId}
          displayName={name}
          relationship={relationship}
        />
      ) : null}
      <OverflowMenu label={`More actions for ${name}`} items={menuItems} />

      <UnfriendDialog
        target={dialog === 'unfriend' ? target : null}
        onClose={() => setDialog(null)}
      />
      <BlockReaderDialog
        target={dialog === 'block' ? target : null}
        onClose={() => setDialog(null)}
        onDone={() => router.replace('/friends?tab=blocked')}
      />
    </div>
  );
}
