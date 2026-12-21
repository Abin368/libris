import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';
import { SOCIAL_SERVICE_PRODUCER } from './friend-request-sent.event.js';
import { USER_BLOCK_AGGREGATE_TYPE } from './user-blocked.event.js';

export const USER_UNBLOCKED_EVENT_TYPE = 'UserUnblocked.v1' as const;
export const USER_UNBLOCKED_EVENT_VERSION = 1 as const;

export type UserUnblockedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof USER_UNBLOCKED_EVENT_TYPE;
  readonly eventVersion: typeof USER_UNBLOCKED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof SOCIAL_SERVICE_PRODUCER;
  readonly aggregateType: typeof USER_BLOCK_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly blockerId: string;
  readonly blockedId: string;
};

export interface UserUnblockedEventInput {
  readonly blockId: string;
  readonly blockerId: string;
  readonly blockedId: string;
}

export function buildUserUnblockedPayload(
  input: UserUnblockedEventInput & {
    readonly eventId: string;
    readonly occurredAt: Date;
  },
): UserUnblockedV1Payload {
  return {
    eventId: input.eventId,
    eventType: USER_UNBLOCKED_EVENT_TYPE,
    eventVersion: USER_UNBLOCKED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: SOCIAL_SERVICE_PRODUCER,
    aggregateType: USER_BLOCK_AGGREGATE_TYPE,
    aggregateId: input.blockId,
    userId: input.blockerId,
    blockerId: input.blockerId,
    blockedId: input.blockedId,
  };
}

export function toUserUnblockedOutboxEvent(
  input: UserUnblockedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: USER_BLOCK_AGGREGATE_TYPE,
    aggregateId: input.blockId,
    eventType: USER_UNBLOCKED_EVENT_TYPE,
    eventVersion: USER_UNBLOCKED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildUserUnblockedPayload({ ...input, eventId, occurredAt }),
  };
}
