import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import {
  FOLLOW_AGGREGATE_TYPE,
  SOCIAL_SERVICE_PRODUCER,
} from './user-followed.event.js';

export const USER_UNFOLLOWED_EVENT_TYPE = 'UserUnfollowed.v1' as const;
export const USER_UNFOLLOWED_EVENT_VERSION = 1 as const;

export type UserUnfollowedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof USER_UNFOLLOWED_EVENT_TYPE;
  readonly eventVersion: typeof USER_UNFOLLOWED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof SOCIAL_SERVICE_PRODUCER;
  readonly aggregateType: typeof FOLLOW_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly followerId: string;
  readonly followingId: string;
};

export interface UserUnfollowedEventInput {
  readonly followId: string;
  readonly followerId: string;
  readonly followingId: string;
}

export interface BuildUserUnfollowedPayloadInput
  extends UserUnfollowedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildUserUnfollowedPayload(
  input: BuildUserUnfollowedPayloadInput,
): UserUnfollowedV1Payload {
  return {
    eventId: input.eventId,
    eventType: USER_UNFOLLOWED_EVENT_TYPE,
    eventVersion: USER_UNFOLLOWED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: SOCIAL_SERVICE_PRODUCER,
    aggregateType: FOLLOW_AGGREGATE_TYPE,
    aggregateId: input.followId,
    userId: input.followerId,
    followerId: input.followerId,
    followingId: input.followingId,
  };
}

export function toUserUnfollowedOutboxEvent(
  input: UserUnfollowedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: FOLLOW_AGGREGATE_TYPE,
    aggregateId: input.followId,
    eventType: USER_UNFOLLOWED_EVENT_TYPE,
    eventVersion: USER_UNFOLLOWED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildUserUnfollowedPayload({ ...input, eventId, occurredAt }),
  };
}