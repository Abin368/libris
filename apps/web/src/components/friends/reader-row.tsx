'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { ReaderAvatar } from '@/components/social/reader-avatar';
import { formatLibrisId } from '@/lib/friends';
import { displayActorName } from '@/lib/social';

interface ReaderRowProps {
  user: {
    id: string;
    librisId: string | null;
    displayName: string;
    avatarUrl: string | null;
  };
  /** Blocked readers have no visible profile, so their row is not a link. */
  linkToProfile?: boolean;
  meta?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
}

export function ReaderRow({
  user,
  linkToProfile = true,
  meta,
  actions,
  footer,
}: ReaderRowProps) {
  const name = displayActorName(user.displayName);
  const librisId = formatLibrisId(user.librisId);

  const identity = (
    <>
      <ReaderAvatar profile={user} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-ink">
          {name}
        </span>
        {librisId ? (
          <span className="block font-mono text-xs text-muted">{librisId}</span>
        ) : null}
      </span>
    </>
  );

  return (
    <div className="py-3">
      <div className="flex items-center gap-3">
        {linkToProfile ? (
          <Link
            href={`/users/${user.id}`}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-md outline-none transition hover:text-accent focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            {identity}
          </Link>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">{identity}</div>
        )}
        {actions ? (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        ) : null}
      </div>
      {meta ? <div className="mt-1 pl-11 text-xs text-muted">{meta}</div> : null}
      {footer ? <div className="mt-1 pl-11">{footer}</div> : null}
    </div>
  );
}
