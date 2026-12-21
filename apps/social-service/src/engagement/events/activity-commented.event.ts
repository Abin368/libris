import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import { SOCIAL_SERVICE_PRODUCER } from '../../friendship/events/friend-request-sent.event.js';
import { ACTIVITY_AGGREGATE_TYPE } from './activity-liked.event.js';

export const ACTIVITY_COMMENTED_EVENT_TYPE = 'ActivityCommented.v1' as const;
export const ACTIVITY_COMMENTED_EVENT_VERSION = 1 as const;

/** Deliberately omits the comment body: consumers only need identities. */
export type ActivityCommentedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof ACTIVITY_COMMENTED_EVENT_TYPE;
  readonly eventVersion: typeof ACTIVITY_COMMENTED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof SOCIAL_SERVICE_PRODUCER;
  readonly aggregateType: typeof ACTIVITY_AGGREGATE_TYPE;
  readonly aggregateId: string;
  /** The comment author. */
  readonly userId: string;
  readonly activityId: string;
  readonly commentId: string;
  readonly activityOwnerId: string;
  readonly activityType: string;
};

export interface ActivityCommentedEventInput {
  readonly activityId: string;
  readonly commentId: string;
  readonly authorId: string;
  readonly activityOwnerId: string;
  readonly activityType: string;
}

export function buildActivityCommentedPayload(
  input: ActivityCommentedEventInput & {
    readonly eventId: string;
    readonly occurredAt: Date;
  },
): ActivityCommentedV1Payload {
  return {
    eventId: input.eventId,
    eventType: ACTIVITY_COMMENTED_EVENT_TYPE,
    eventVersion: ACTIVITY_COMMENTED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: SOCIAL_SERVICE_PRODUCER,
    aggregateType: ACTIVITY_AGGREGATE_TYPE,
    aggregateId: input.activityId,
    userId: input.authorId,
    activityId: input.activityId,
    commentId: input.commentId,
    activityOwnerId: input.activityOwnerId,
    activityType: input.activityType,
  };
}

export function toActivityCommentedOutboxEvent(
  input: ActivityCommentedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: ACTIVITY_AGGREGATE_TYPE,
    aggregateId: input.activityId,
    eventType: ACTIVITY_COMMENTED_EVENT_TYPE,
    eventVersion: ACTIVITY_COMMENTED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildActivityCommentedPayload({ ...input, eventId, occurredAt }),
  };
}
