import type { OutboxEventToWrite } from '../../outbox/outbox-writer.service.js';

export const USER_PROFILE_UPDATED_EVENT_TYPE = 'UserProfileUpdated.v1' as const;
export const USER_PROFILE_UPDATED_EVENT_VERSION = 1 as const;
export const USER_SERVICE_PRODUCER = 'user-service' as const;
export const USER_PROFILE_AGGREGATE_TYPE = 'UserProfile' as const;

export const PROFILE_MUTABLE_FIELDS = [
  'displayName',
  'bio',
  'avatarUrl',
  'preferredGenres',
] as const;

export type ProfileMutableField = (typeof PROFILE_MUTABLE_FIELDS)[number];

export type UserProfileSnapshot = {
  readonly displayName: string | null;
  readonly bio: string | null;
  readonly avatarUrl: string | null;
  readonly preferredGenres: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
};

/**
 * Versioned payload stored in `outbox_events.payload` for `UserProfileUpdated.v1`.
 *
 * Mapped field by field from User Service domain state only: authentication
 * credentials, tokens and internal columns can never enter this contract.
 */
export type UserProfileUpdatedV1Payload = {
  readonly eventId: string;
  readonly eventType: typeof USER_PROFILE_UPDATED_EVENT_TYPE;
  readonly eventVersion: typeof USER_PROFILE_UPDATED_EVENT_VERSION;
  readonly occurredAt: string;
  readonly producer: typeof USER_SERVICE_PRODUCER;
  readonly aggregateType: typeof USER_PROFILE_AGGREGATE_TYPE;
  readonly aggregateId: string;
  readonly userId: string;
  readonly profileVersion: number;
  readonly changedFields: readonly ProfileMutableField[];
  readonly created: boolean;
  readonly profile: UserProfileSnapshot;
};

export interface ProfileSnapshotSource {
  readonly displayName: string | null;
  readonly bio: string | null;
  readonly avatarUrl: string | null;
  readonly preferredGenres: readonly string[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface UserProfileUpdatedEventInput {
  readonly userId: string;
  readonly profileVersion: number;
  readonly changedFields: readonly ProfileMutableField[];
  readonly created: boolean;
  readonly profile: ProfileSnapshotSource;
}

export interface BuildUserProfileUpdatedPayloadInput extends UserProfileUpdatedEventInput {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export function buildUserProfileUpdatedPayload(
  input: BuildUserProfileUpdatedPayloadInput,
): UserProfileUpdatedV1Payload {
  return {
    eventId: input.eventId,
    eventType: USER_PROFILE_UPDATED_EVENT_TYPE,
    eventVersion: USER_PROFILE_UPDATED_EVENT_VERSION,
    occurredAt: input.occurredAt.toISOString(),
    producer: USER_SERVICE_PRODUCER,
    aggregateType: USER_PROFILE_AGGREGATE_TYPE,
    aggregateId: input.userId,
    userId: input.userId,
    profileVersion: input.profileVersion,
    changedFields: [...input.changedFields],
    created: input.created,
    profile: {
      displayName: input.profile.displayName,
      bio: input.profile.bio,
      avatarUrl: input.profile.avatarUrl,
      preferredGenres: [...input.profile.preferredGenres],
      createdAt: input.profile.createdAt.toISOString(),
      updatedAt: input.profile.updatedAt.toISOString(),
    },
  };
}

export function toUserProfileUpdatedOutboxEvent(
  input: UserProfileUpdatedEventInput,
): OutboxEventToWrite {
  return {
    aggregateType: USER_PROFILE_AGGREGATE_TYPE,
    aggregateId: input.userId,
    eventType: USER_PROFILE_UPDATED_EVENT_TYPE,
    eventVersion: USER_PROFILE_UPDATED_EVENT_VERSION,
    buildPayload: ({ eventId, occurredAt }) =>
      buildUserProfileUpdatedPayload({
        ...input,
        eventId,
        occurredAt,
      }),
  };
}
