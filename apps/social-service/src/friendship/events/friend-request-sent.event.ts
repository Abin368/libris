import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';

export const FRIEND_REQUEST_SENT_EVENT_TYPE = 'FriendRequestSent.v1' as const;
export const FRIEND_REQUEST_SENT_EVENT_VERSION = 1 as const;
export const SOCIAL_SERVICE_PRODUCER = 'social-service' as const;
export const FRIEND_REQUEST_AGGREGATE_TYPE = 'FriendRequest' as const;

export type FriendRequestSentV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof FRIEND_REQUEST_SENT_EVENT_TYPE;
  readonly eventVersion: typeof FRIEND_REQUEST_SENT_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof SOCIAL_SERVICE_PRODUCER;
  readonly aggregateType: typeof FRIEND_REQUEST_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly requestId: string;
  readonly requesterId: string;
  readonly recipientId: string;
};

export interface FriendRequestSentEventInput {
  readonly requestId: string;
  readonly requesterId: string;
  readonly recipientId: string;
}

export function buildFriendRequestSentPayload(
  input: FriendRequestSentEventInput & {
    readonly eventId: string;
    readonly occurredAt: Date;
  },
): FriendRequestSentV1Payload {
  return {
    eventId: input.eventId,
    eventType: FRIEND_REQUEST_SENT_EVENT_TYPE,
    eventVersion: FRIEND_REQUEST_SENT_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: SOCIAL_SERVICE_PRODUCER,
    aggregateType: FRIEND_REQUEST_AGGREGATE_TYPE,
    aggregateId: input.requestId,
    userId: input.requesterId,
    requestId: input.requestId,
    requesterId: input.requesterId,
    recipientId: input.recipientId,
  };
}

export function toFriendRequestSentOutboxEvent(
  input: FriendRequestSentEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: FRIEND_REQUEST_AGGREGATE_TYPE,
    aggregateId: input.requestId,
    eventType: FRIEND_REQUEST_SENT_EVENT_TYPE,
    eventVersion: FRIEND_REQUEST_SENT_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildFriendRequestSentPayload({ ...input, eventId, occurredAt }),
  };
}
