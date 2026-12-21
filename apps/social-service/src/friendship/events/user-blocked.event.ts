import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import { SOCIAL_SERVICE_PRODUCER } from './friend-request-sent.event.js';

export const USER_BLOCKED_EVENT_TYPE = 'UserBlocked.v1' as const;
export const USER_BLOCKED_EVENT_VERSION = 1 as const;
export const USER_BLOCK_AGGREGATE_TYPE = 'UserBlock' as const;

export type UserBlockedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof USER_BLOCKED_EVENT_TYPE;
  readonly eventVersion: typeof USER_BLOCKED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof SOCIAL_SERVICE_PRODUCER;
  readonly aggregateType: typeof USER_BLOCK_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly blockerId: string;
  readonly blockedId: string;
};

export interface UserBlockedEventInput {
  readonly blockId: string;
  readonly blockerId: string;
  readonly blockedId: string;
}

export function buildUserBlockedPayload(
  input: UserBlockedEventInput & {
    readonly eventId: string;
    readonly occurredAt: Date;
  },
): UserBlockedV1Payload {
  return {
    eventId: input.eventId,
    eventType: USER_BLOCKED_EVENT_TYPE,
    eventVersion: USER_BLOCKED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: SOCIAL_SERVICE_PRODUCER,
    aggregateType: USER_BLOCK_AGGREGATE_TYPE,
    aggregateId: input.blockId,
    userId: input.blockerId,
    blockerId: input.blockerId,
    blockedId: input.blockedId,
  };
}

export function toUserBlockedOutboxEvent(
  input: UserBlockedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: USER_BLOCK_AGGREGATE_TYPE,
    aggregateId: input.blockId,
    eventType: USER_BLOCKED_EVENT_TYPE,
    eventVersion: USER_BLOCKED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildUserBlockedPayload({ ...input, eventId, occurredAt }),
  };
}
