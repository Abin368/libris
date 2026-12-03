'use client';

import Image from 'next/image';

import { actorInitials, displayActorName } from '@/lib/social';
import type { SocialActor } from '@/lib/social';

type ReaderAvatarProps = {
  profile: Pick<SocialActor, 'displayName' | 'avatarUrl'>;
  size?: 'sm' | 'md';
};

const sizeClasses = {
  sm: 'h-8 w-8 text-[10px]',
  md: 'h-12 w-12 text-xs',
} as const;

export function ReaderAvatar({ profile, size = 'sm' }: ReaderAvatarProps) {
  const className = `${sizeClasses[size]} relative shrink-0 overflow-hidden rounded-full border border-ink/10 bg-mist`;

  if (profile.avatarUrl) {
    const label = displayActorName(profile.displayName);
    return (
      <div className={className}>
        <Image
          src={profile.avatarUrl}
          alt={label}
          fill
          className="object-cover"
          sizes={size === 'sm' ? '32px' : '48px'}
        />
      </div>
    );
  }

  return (
    <div
      className={`${className} flex items-center justify-center font-medium text-ink/70`}
      aria-hidden
    >
      {actorInitials(profile.displayName)}
    </div>
  );
}