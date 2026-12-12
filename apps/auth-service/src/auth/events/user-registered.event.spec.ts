import {
  AUTH_SERVICE_PRODUCER,
  buildUserRegisteredPayload,
  toUserRegisteredOutboxEvent,
  USER_AGGREGATE_TYPE,
  USER_REGISTERED_EVENT_TYPE,
  USER_REGISTERED_EVENT_VERSION,
} from './user-registered.event.js';

const EVENT_ID = '0192f5a0-1111-7000-8000-000000000099';
const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const OCCURRED_AT = new Date('2026-12-11T12:00:00.000Z');

describe('UserRegistered.v1 event contract', () => {
  it('builds the typed payload with only envelope fields and userId', () => {
    const payload = buildUserRegisteredPayload({
      eventId: EVENT_ID,
      occurredAt: OCCURRED_AT,
      userId: USER_ID,
    });

    expect(payload).toStrictEqual({
      eventId: EVENT_ID,
      eventType: USER_REGISTERED_EVENT_TYPE,
      eventVersion: USER_REGISTERED_EVENT_VERSION,
      occurredAt: '2026-12-11T12:00:00.000Z',
      producer: AUTH_SERVICE_PRODUCER,
      aggregateType: USER_AGGREGATE_TYPE,
      aggregateId: USER_ID,
      userId: USER_ID,
    });
    expect(payload).not.toHaveProperty('email');
    expect(payload).not.toHaveProperty('password');
    expect(payload).not.toHaveProperty('passwordHash');
  });

  it('builds an OutboxEventToWrite descriptor bound to the user aggregate', () => {
    const descriptor = toUserRegisteredOutboxEvent({ userId: USER_ID });

    expect(descriptor).toMatchObject({
      aggregateType: USER_AGGREGATE_TYPE,
      aggregateId: USER_ID,
      eventType: USER_REGISTERED_EVENT_TYPE,
      eventVersion: USER_REGISTERED_EVENT_VERSION,
    });

    const payload = descriptor.buildPayload({
      eventId: EVENT_ID,
      occurredAt: OCCURRED_AT,
    });
    expect(payload.userId).toBe(USER_ID);
    expect(payload.eventId).toBe(EVENT_ID);
  });
});