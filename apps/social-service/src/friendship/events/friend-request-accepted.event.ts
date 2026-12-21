import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import {
  FRIEND_REQUEST_AGGREGATE_TYPE,
  SOCIAL_SERVICE_PRODUCER,
} from './friend-request-sent.event.js';

export const FRIEND_REQUEST_ACCEPTED_EVENT_TYPE =
  'FriendRequestAccepted.v1' as const;
export const FRIEND_REQUEST_ACCEPTED_EVENT_VERSION = 1 as const;
export const FRIENDSHIP_AGGREGATE_TYPE = 'Friendship' as const;

export type FriendRequestAcceptedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof FRIEND_REQUEST_ACCEPTED_EVENT_TYPE;
  readonly eventVersion: typeof FRIEND_REQUEST_ACCEPTED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof SOCIAL_SERVICE_PRODUCER;
  readonly aggregateType: typeof FRIENDSHIP_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly requestId: string;
  readonly requesterId: string;
  readonly recipientId: string;
  readonly friendshipId: string;
};

export interface FriendRequestAcceptedEventInput {
  readonly requestId: string;
  /** Original requester; this is the notification recipient. */
  readonly requesterId: string;
  /** User who accepted, including reverse-request auto-accept. */
  readonly recipientId: string;
  readonly friendshipId: string;
}

export function buildFriendRequestAcceptedPayload(
  input: FriendRequestAcceptedEventInput & {
    readonly eventId: string;
    readonly occurredAt: Date;
  },
): FriendRequestAcceptedV1Payload {
  return {
    eventId: input.eventId,
    eventType: FRIEND_REQUEST_ACCEPTED_EVENT_TYPE,
    eventVersion: FRIEND_REQUEST_ACCEPTED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: SOCIAL_SERVICE_PRODUCER,
    aggregateType: FRIENDSHIP_AGGREGATE_TYPE,
    aggregateId: input.friendshipId,
    userId: input.recipientId,
    requestId: input.requestId,
    requesterId: input.requesterId,
    recipientId: input.recipientId,
    friendshipId: input.friendshipId,
  };
}

export function toFriendRequestAcceptedOutboxEvent(
  input: FriendRequestAcceptedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: FRIENDSHIP_AGGREGATE_TYPE,
    aggregateId: input.friendshipId,
    eventType: FRIEND_REQUEST_ACCEPTED_EVENT_TYPE,
    eventVersion: FRIEND_REQUEST_ACCEPTED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildFriendRequestAcceptedPayload({ ...input, eventId, occurredAt }),
  };
}

export { FRIEND_REQUEST_AGGREGATE_TYPE };
