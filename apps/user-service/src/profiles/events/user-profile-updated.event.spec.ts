import {
  buildUserProfileUpdatedPayload,
  type ProfileMutableField,
  toUserProfileUpdatedOutboxEvent,
  USER_PROFILE_AGGREGATE_TYPE,
  USER_PROFILE_UPDATED_EVENT_TYPE,
  USER_PROFILE_UPDATED_EVENT_VERSION,
  USER_SERVICE_PRODUCER,
} from './user-profile-updated.event.js';

const EVENT_ID = '0192f5a0-1111-7000-8000-000000000099';
const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const CREATED_AT = new Date('2026-11-29T18:30:00.000Z');
const UPDATED_AT = new Date('2026-11-30T10:15:00.000Z');
const OCCURRED_AT = new Date('2026-11-30T10:15:00.050Z');

describe('UserProfileUpdated.v1 event contract', () => {
  it('builds the complete typed payload with an explicit profile snapshot', () => {
    const changedFields: ProfileMutableField[] = [
      'displayName',
      'bio',
      'preferredGenres',
    ];

    const payload = buildUserProfileUpdatedPayload({
      eventId: EVENT_ID,
      occurredAt: OCCURRED_AT,
      userId: USER_ID,
      profileVersion: 3,
      changedFields,
      created: false,
      profile: {
        displayName: 'Reader One',
        bio: 'I like books.',
        avatarUrl: 'https://cdn.example.com/avatars/1.png',
        preferredGenres: ['fantasy', 'mystery'],
        createdAt: CREATED_AT,
        updatedAt: UPDATED_AT,
      },
    });

    // Mutating the caller's array afterwards must not alter the payload.
    changedFields.push('avatarUrl');

    expect(payload).toStrictEqual({
      eventId: EVENT_ID,
      eventType: USER_PROFILE_UPDATED_EVENT_TYPE,
      eventVersion: USER_PROFILE_UPDATED_EVENT_VERSION,
      occurredAt: '2026-11-30T10:15:00.050Z',
      producer: USER_SERVICE_PRODUCER,
      aggregateType: USER_PROFILE_AGGREGATE_TYPE,
      aggregateId: USER_ID,
      userId: USER_ID,
      profileVersion: 3,
      changedFields: ['displayName', 'bio', 'preferredGenres'],
      created: false,
      profile: {
        displayName: 'Reader One',
        bio: 'I like books.',
        avatarUrl: 'https://cdn.example.com/avatars/1.png',
        preferredGenres: ['fantasy', 'mystery'],
        createdAt: '2026-11-29T18:30:00.000Z',
        updatedAt: '2026-11-30T10:15:00.000Z',
      },
    });
  });

  it('strips extraneous or secret properties from the source profile object', () => {
    const sourceWithSecrets = {
      id: USER_ID,
      displayName: 'Reader',
      bio: null,
      avatarUrl: null,
      preferredGenres: [] as const,
      profileVersion: 1,
      createdAt: CREATED_AT,
      updatedAt: UPDATED_AT,
      password: 'plaintext-password',
      passwordHash: '$argon2id$secret',
      accessToken: 'eyJhbGciOiJFUzI1NiJ9.secret',
      refreshToken: 'refresh-secret',
      email: 'reader@example.com',
    };

    const payload = buildUserProfileUpdatedPayload({
      eventId: EVENT_ID,
      occurredAt: OCCURRED_AT,
      userId: USER_ID,
      profileVersion: 1,
      changedFields: ['displayName'],
      created: true,
      profile: sourceWithSecrets,
    });

    expect(Object.keys(payload).sort()).toEqual([
      'aggregateId',
      'aggregateType',
      'changedFields',
      'created',
      'eventId',
      'eventType',
      'eventVersion',
      'occurredAt',
      'producer',
      'profile',
      'profileVersion',
      'userId',
    ]);
    expect(Object.keys(payload.profile).sort()).toEqual([
      'avatarUrl',
      'bio',
      'createdAt',
      'displayName',
      'preferredGenres',
      'updatedAt',
    ]);

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toMatch(
      /password|argon2|accessToken|refreshToken|eyJhbGci|reader@example\.com/i,
    );
  });

  it('builds an OutboxEventToWrite descriptor bound to the outbox UUID', () => {
    const descriptor = toUserProfileUpdatedOutboxEvent({
      userId: USER_ID,
      profileVersion: 1,
      changedFields: ['displayName'],
      created: true,
      profile: {
        displayName: 'First Name',
        bio: null,
        avatarUrl: null,
        preferredGenres: [],
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    });

    expect(descriptor.aggregateType).toBe('UserProfile');
    expect(descriptor.aggregateId).toBe(USER_ID);
    expect(descriptor.eventType).toBe('UserProfileUpdated.v1');
    expect(descriptor.eventVersion).toBe(1);

    const payload = descriptor.buildPayload({
      eventId: EVENT_ID,
      occurredAt: OCCURRED_AT,
    });

    expect(payload.eventId).toBe(EVENT_ID);
    expect(payload.created).toBe(true);
    expect(payload.profileVersion).toBe(1);
  });
});
