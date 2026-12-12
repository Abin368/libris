import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';

export const USER_REGISTERED_EVENT_TYPE = 'UserRegistered.v1' as const;
export const USER_REGISTERED_EVENT_VERSION = 1 as const;
export const AUTH_SERVICE_PRODUCER = 'auth-service' as const;
export const USER_AGGREGATE_TYPE = 'User' as const;

/**
 * Versioned payload stored in `outbox_events.payload` for `UserRegistered.v1`.
 * Contains only the user identifier and envelope metadata — never credentials.
 */
export type UserRegisteredV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof USER_REGISTERED_EVENT_TYPE;
  readonly eventVersion: typeof USER_REGISTERED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof AUTH_SERVICE_PRODUCER;
  readonly aggregateType: typeof USER_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
};

export interface UserRegisteredEventInput {
  readonly userId: string;
}

export interface BuildUserRegisteredPayloadInput extends UserRegisteredEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildUserRegisteredPayload(
  input: BuildUserRegisteredPayloadInput,
): UserRegisteredV1Payload {
  return {
    eventId: input.eventId,
    eventType: USER_REGISTERED_EVENT_TYPE,
    eventVersion: USER_REGISTERED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: AUTH_SERVICE_PRODUCER,
    aggregateType: USER_AGGREGATE_TYPE,
    aggregateId: input.userId,
    userId: input.userId,
  };
}

export function toUserRegisteredOutboxEvent(
  input: UserRegisteredEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: USER_AGGREGATE_TYPE,
    aggregateId: input.userId,
    eventType: USER_REGISTERED_EVENT_TYPE,
    eventVersion: USER_REGISTERED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildUserRegisteredPayload({
        ...input,
        eventId,
        occurredAt,
      }),
  };
}