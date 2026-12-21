export const USER_BLOCKED_ROUTING_KEY = 'UserBlocked.v1' as const;
export const USER_UNBLOCKED_ROUTING_KEY = 'UserUnblocked.v1' as const;

export const BLOCK_CONSUMER_ROUTING_KEYS = [
  USER_BLOCKED_ROUTING_KEY,
  USER_UNBLOCKED_ROUTING_KEY,
] as const;

export type BlockConsumerRoutingKey =
  (typeof BLOCK_CONSUMER_ROUTING_KEYS)[number];

export type UserBlockLifecycleV1Payload = {
  readonly eventId: string;
  readonly eventType: string;
  readonly eventVersion: number;
  readonly occurredAt: string;
  readonly producer: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly userId: string;
  readonly blockerId: string;
  readonly blockedId: string;
};

export class PermanentEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentEventError';
  }
}

export class TransientEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransientEventError';
  }
}
