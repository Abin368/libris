import { z } from 'zod';

import { parseLibrisIdInput } from '../../user-service/libris-id.js';

const librisIdField = z
  .string()
  .min(1)
  .transform((raw, ctx) => {
    const suffix = parseLibrisIdInput(raw);
    if (suffix === null) {
      ctx.addIssue({ code: 'custom', message: 'Invalid Libris ID' });
      return z.NEVER;
    }
    return raw;
  });

export const sendFriendRequestSchema = z
  .strictObject({
    userId: z.uuid().optional(),
    librisId: librisIdField.optional(),
  })
  .superRefine((value, ctx) => {
    const hasUserId = value.userId !== undefined;
    const hasLibrisId = value.librisId !== undefined;
    if (hasUserId === hasLibrisId) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provide exactly one of userId or librisId',
      });
    }
  });

export type SendFriendRequestDto = z.infer<typeof sendFriendRequestSchema>;

export const discoveryQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type DiscoveryQuery = z.infer<typeof discoveryQuerySchema>;

export const requestIdParamSchema = z.uuid();
export type RequestIdParam = z.infer<typeof requestIdParamSchema>;

export type RelationshipStatus =
  | 'none'
  | 'outgoing_pending'
  | 'incoming_pending'
  | 'friends';

export interface RelationshipUserDto {
  id: string;
  librisId: string | null;
  displayName: string;
  avatarUrl: string | null;
}

export interface SendFriendRequestResponse {
  requestId: string | null;
  status: 'PENDING' | 'ACCEPTED';
  outcome: 'created' | 'already_pending' | 'already_friends' | 'auto_accepted';
  friendshipId: string | null;
  user: RelationshipUserDto;
}

export interface FriendRequestItemDto {
  id: string;
  status: 'PENDING';
  createdAt: string;
  user: RelationshipUserDto;
}

export interface PaginatedFriendRequestsDto {
  items: FriendRequestItemDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface FriendListItemDto {
  userId: string;
  since: string;
  profile: RelationshipUserDto;
}

export interface PaginatedFriendsDto {
  items: FriendListItemDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface BlockListItemDto {
  userId: string;
  createdAt: string;
  profile: RelationshipUserDto;
}

export interface PaginatedBlocksDto {
  items: BlockListItemDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface DiscoveryItemDto {
  id: string;
  librisId: string | null;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  relationship: RelationshipStatus;
}

export interface PaginatedDiscoveryDto {
  items: DiscoveryItemDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface AcceptFriendRequestResponse {
  requestId: string;
  status: 'ACCEPTED';
  friendshipId: string;
  user: RelationshipUserDto;
}
