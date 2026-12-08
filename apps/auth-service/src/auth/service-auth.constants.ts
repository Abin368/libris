/** Audience claim for internal service JWTs. */
export const SERVICE_TOKEN_AUDIENCE = 'libris-internal';

/** Distinguishes service tokens from user access tokens. */
export const SERVICE_TOKEN_USE = 'service';

/** Registered internal service identities (never caller-selected). */
export const NOTIFICATION_SERVICE_ID = 'notification-service';

/** Permission required to read the administrator directory. */
export const ADMINS_READ_PERMISSION = 'admins:read';

/** Permissions Auth Service may grant to notification-service. */
export const NOTIFICATION_SERVICE_PERMISSIONS = [
  ADMINS_READ_PERMISSION,
] as const;
