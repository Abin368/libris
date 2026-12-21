'use client';

import { Check, Clock, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import {
  CompactButton,
  InlineMessage,
  StatusPill,
} from '@/components/friends/compact-button';
import { useSendFriendRequest } from '@/hooks/use-friends';
import {
  friendshipErrorMessage,
  sendOutcomeMessage,
  type RelationshipStatus,
} from '@/lib/friends';

interface FriendshipActionProps {
  userId: string;
  displayName: string;
  relationship: RelationshipStatus;
}

/**
 * Add / accept action for a reader, driven by the backend relationship status.
 * Sending to a reader who already asked you is accepted server-side, so
 * "Accept" reuses the same request.
 */
export function FriendshipAction({
  userId,
  displayName,
  relationship,
}: FriendshipActionProps) {
  const send = useSendFriendRequest();
  const [message, setMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  async function onSend() {
    if (send.isPending) {
      return;
    }
    setMessage(null);
    try {
      const result = await send.mutateAsync({ userId });
      setMessage({ tone: 'success', text: sendOutcomeMessage(result.outcome) });
    } catch (error) {
      setMessage({
        tone: 'error',
        text: friendshipErrorMessage(error, 'Could not send friend request.'),
      });
    }
  }

  let control: React.ReactNode;
  if (relationship === 'friends') {
    control = (
      <StatusPill>
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        Friends
      </StatusPill>
    );
  } else if (relationship === 'outgoing_pending') {
    control = (
      <Link
        href="/friends?tab=requests"
        className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        aria-label={`Friend request to ${displayName} pending — manage requests`}
      >
        <StatusPill>
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Requested
        </StatusPill>
      </Link>
    );
  } else if (relationship === 'incoming_pending') {
    control = (
      <CompactButton
        variant="primary"
        disabled={send.isPending}
        aria-label={`Accept friend request from ${displayName}`}
        onClick={() => void onSend()}
      >
        <Check className="h-4 w-4" aria-hidden="true" />
        {send.isPending ? 'Accepting…' : 'Accept'}
      </CompactButton>
    );
  } else {
    control = (
      <CompactButton
        variant="primary"
        disabled={send.isPending}
        aria-label={`Add ${displayName} as a friend`}
        onClick={() => void onSend()}
      >
        <UserPlus className="h-4 w-4" aria-hidden="true" />
        {send.isPending ? 'Sending…' : 'Add friend'}
      </CompactButton>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {control}
      {message ? (
        <InlineMessage tone={message.tone}>{message.text}</InlineMessage>
      ) : null}
    </div>
  );
}
