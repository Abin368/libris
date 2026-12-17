export const USER_REGISTERED_ROUTING_KEY = 'UserRegistered.v1' as const;

export const REGISTRATION_CONSUMER_ROUTING_KEYS = [
  USER_REGISTERED_ROUTING_KEY,
] as const;

export type RegistrationConsumerRoutingKey =
  (typeof REGISTRATION_CONSUMER_ROUTING_KEYS)[number];

/** Payload shape published by Auth Service for `UserRegistered.v1`. */
export type UserRegisteredV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof USER_REGISTERED_ROUTING_KEY;
  readonly eventVersion: number;
  readonly occurredAt: string;
  readonly producer: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly userId: string;
};

/** Permanently invalid event — dead-letter without retry republish. */
export class PermanentEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentEventError';
  }
}

/** Transient infrastructure failure — retry with durable republish. */
export class TransientEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransientEventError';
  }
}