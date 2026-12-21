import { ApiError } from '@/lib/api-client';

export type RelationshipStatus =
  | 'none'
  | 'outgoing_pending'
  | 'incoming_pending'
  | 'friends';

export interface RelationshipUser {
  id: string;
  librisId: string | null;
  displayName: string;
  avatarUrl: string | null;
}

export interface DiscoveryItem {
  id: string;
  librisId: string | null;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  relationship: RelationshipStatus;
}

export interface PaginatedDiscovery {
  items: DiscoveryItem[];
  total: number;
  limit: number;
  offset: number;
}

export type SendFriendRequestOutcome =
  | 'created'
  | 'already_pending'
  | 'already_friends'
  | 'auto_accepted';

export interface SendFriendRequestResponse {
  requestId: string | null;
  status: 'PENDING' | 'ACCEPTED';
  outcome: SendFriendRequestOutcome;
  friendshipId: string | null;
  user: RelationshipUser;
}

export type SendFriendRequestInput =
  | { userId: string; librisId?: never }
  | { librisId: string; userId?: never };

export interface AcceptFriendRequestResponse {
  requestId: string;
  status: 'ACCEPTED';
  friendshipId: string;
  user: RelationshipUser;
}

export interface FriendRequestItem {
  id: string;
  status: 'PENDING';
  createdAt: string;
  user: RelationshipUser;
}

export interface PaginatedFriendRequests {
  items: FriendRequestItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface FriendListItem {
  userId: string;
  since: string;
  profile: RelationshipUser;
}

export interface PaginatedFriends {
  items: FriendListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface BlockListItem {
  userId: string;
  createdAt: string;
  profile: RelationshipUser;
}

export interface PaginatedBlocks {
  items: BlockListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DiscoveryParams {
  q: string;
  limit?: number;
  offset?: number;
}

export const DISCOVERY_MIN_QUERY_LENGTH = 2;
export const DISCOVERY_MAX_QUERY_LENGTH = 100;

const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LIBRIS_ID_PATTERN = new RegExp(`^(LB-)?[${CROCKFORD_BASE32}]{8}$`);

/** Mirrors the backend parser: optional `LB-` prefix + 8 Crockford chars. */
export function looksLikeLibrisId(raw: string): boolean {
  return LIBRIS_ID_PATTERN.test(raw.trim().toUpperCase());
}

/** Search text the discovery endpoint will accept, or null if too short. */
export function normaliseDiscoveryQuery(raw: string): string | null {
  const trimmed = raw.trim().slice(0, DISCOVERY_MAX_QUERY_LENGTH);
  return trimmed.length >= DISCOVERY_MIN_QUERY_LENGTH ? trimmed : null;
}

export function formatLibrisId(librisId: string | null | undefined): string | null {
  if (!librisId) {
    return null;
  }
  return librisId.toUpperCase().startsWith('LB-') ? librisId : `LB-${librisId}`;
}

export function relationshipAfterSend(
  outcome: SendFriendRequestOutcome,
): RelationshipStatus {
  return outcome === 'created' || outcome === 'already_pending'
    ? 'outgoing_pending'
    : 'friends';
}

export function sendOutcomeMessage(outcome: SendFriendRequestOutcome): string {
  switch (outcome) {
    case 'created':
      return 'Friend request sent.';
    case 'already_pending':
      return 'Request already pending.';
    case 'already_friends':
      return 'You are already friends.';
    case 'auto_accepted':
      return 'They had already asked — you are now friends.';
  }
}

export function formatFriendDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * User-facing copy for a failed friendship action. 404 is how the backend
 * reports both missing and blocked users, so it is deliberately vague.
 */
export function friendshipErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (!(error instanceof ApiError)) {
    return fallback;
  }
  switch (error.status) {
    case 404:
      return 'This reader is no longer available.';
    case 409:
      return 'This request is no longer pending.';
    case 429:
      return 'Too many attempts. Please wait a moment and try again.';
    case 400:
    case 403:
      return error.message || fallback;
    default:
      return fallback;
  }
}

export function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
