import type { CatalogBookDisplay } from '../../book-catalog/book-catalog.client.js';
import type { ActivityType } from '../../generated/prisma/client.js';
import type { PublicUserProfile } from '../../user-service/user-service.client.js';
import type { ActivityMetadata } from '../../events/activity-events.js';
import type { ActivityEngagementDto } from '../../engagement/dto/engagement.dto.js';

export interface ActorDto {
  id: string;
  librisId?: string | null;
  displayName: string;
  avatarUrl: string | null;
}

export interface BookDto {
  id: string;
  title: string;
  authors: string[];
  coverImageUrl: string | null;
}

export function toActorDto(profile: PublicUserProfile): ActorDto {
  return {
    id: profile.id,
    librisId: profile.librisId ?? null,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
  };
}

export function toBookDto(book: CatalogBookDisplay | null): BookDto | null {
  if (book === null) {
    return null;
  }
  return {
    id: book.id,
    title: book.title,
    authors: book.authors,
    coverImageUrl: book.coverImageUrl,
  };
}

export interface ActivityItemDto {
  id: string;
  activityType: ActivityType;
  occurredAt: string;
  actor: ActorDto;
  book: BookDto | null;
  metadata: ActivityMetadata;
  reviewId: string | null;
  libraryEntryId: string | null;
  /**
   * `null` while likes and comments are disabled, and always `null` unless
   * the viewer is the activity owner or an accepted friend.
   */
  engagement: ActivityEngagementDto | null;
}

export interface PaginatedActivitiesDto {
  items: ActivityItemDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface FriendFeedPageDto {
  items: ActivityItemDto[];
  nextCursor: string | null;
}

export interface FollowListItemDto {
  userId: string;
  profile: ActorDto;
}

export interface PaginatedFollowListDto {
  items: FollowListItemDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface MyFollowingDto {
  following: ActorDto[];
}

export interface FollowCountsDto {
  followers: number;
  following: number;
}