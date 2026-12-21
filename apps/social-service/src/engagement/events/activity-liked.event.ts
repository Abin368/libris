import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import { SOCIAL_SERVICE_PRODUCER } from '../../friendship/events/friend-request-sent.event.js';

export const ACTIVITY_LIKED_EVENT_TYPE = 'ActivityLiked.v1' as const;
export const ACTIVITY_LIKED_EVENT_VERSION = 1 as const;
export const ACTIVITY_AGGREGATE_TYPE = 'Activity' as const;

export type ActivityLikedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof ACTIVITY_LIKED_EVENT_TYPE;
  readonly eventVersion: typeof ACTIVITY_LIKED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof SOCIAL_SERVICE_PRODUCER;
  readonly aggregateType: typeof ACTIVITY_AGGREGATE_TYPE;
  readonly aggregateId: string;
  /** The user who liked the activity. */
  readonly userId: string;
  readonly activityId: string;
  readonly likeId: string;
  readonly activityOwnerId: string;
  readonly activityType: string;
};

export interface ActivityLikedEventInput {
  readonly activityId: string;
  readonly likeId: string;
  readonly likerId: string;
  readonly activityOwnerId: string;
  readonly activityType: string;
}

export function buildActivityLikedPayload(
  input: ActivityLikedEventInput & {
    readonly eventId: string;
    readonly occurredAt: Date;
  },
): ActivityLikedV1Payload {
  return {
    eventId: input.eventId,
    eventType: ACTIVITY_LIKED_EVENT_TYPE,
    eventVersion: ACTIVITY_LIKED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: SOCIAL_SERVICE_PRODUCER,
    aggregateType: ACTIVITY_AGGREGATE_TYPE,
    aggregateId: input.activityId,
    userId: input.likerId,
    activityId: input.activityId,
    likeId: input.likeId,
    activityOwnerId: input.activityOwnerId,
    activityType: input.activityType,
  };
}

export function toActivityLikedOutboxEvent(
  input: ActivityLikedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: ACTIVITY_AGGREGATE_TYPE,
    aggregateId: input.activityId,
    eventType: ACTIVITY_LIKED_EVENT_TYPE,
    eventVersion: ACTIVITY_LIKED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildActivityLikedPayload({ ...input, eventId, occurredAt }),
  };
}
