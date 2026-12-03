import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';

export const USER_FOLLOWED_EVENT_TYPE = 'UserFollowed.v1' as const;
export const USER_FOLLOWED_EVENT_VERSION = 1 as const;
export const SOCIAL_SERVICE_PRODUCER = 'social-service' as const;
export const FOLLOW_AGGREGATE_TYPE = 'Follow' as const;

export type UserFollowedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof USER_FOLLOWED_EVENT_TYPE;
  readonly eventVersion: typeof USER_FOLLOWED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof SOCIAL_SERVICE_PRODUCER;
  readonly aggregateType: typeof FOLLOW_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly followerId: string;
  readonly followingId: string;
};

export interface UserFollowedEventInput {
  readonly followId: string;
  readonly followerId: string;
  readonly followingId: string;
}

export interface BuildUserFollowedPayloadInput extends UserFollowedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildUserFollowedPayload(
  input: BuildUserFollowedPayloadInput,
): UserFollowedV1Payload {
  return {
    eventId: input.eventId,
    eventType: USER_FOLLOWED_EVENT_TYPE,
    eventVersion: USER_FOLLOWED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: SOCIAL_SERVICE_PRODUCER,
    aggregateType: FOLLOW_AGGREGATE_TYPE,
    aggregateId: input.followId,
    userId: input.followerId,
    followerId: input.followerId,
    followingId: input.followingId,
  };
}

export function toUserFollowedOutboxEvent(
  input: UserFollowedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: FOLLOW_AGGREGATE_TYPE,
    aggregateId: input.followId,
    eventType: USER_FOLLOWED_EVENT_TYPE,
    eventVersion: USER_FOLLOWED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildUserFollowedPayload({ ...input, eventId, occurredAt }),
  };
}