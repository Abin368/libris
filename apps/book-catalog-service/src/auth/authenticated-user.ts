import type { UserRole } from './user-role.js';

/**
 * The caller as established by a verified access token. Deliberately minimal:
 * only what the token proves, never anything read from the request body.
 */
export interface AuthenticatedUser {
  /** The user's ID: a UUID, taken from the token's `sub` claim. */
  readonly id: string;
  /** Authorization role from the token's `role` claim (defaults to USER). */
  readonly role: UserRole;
}

/**
 * The subset of Fastify's request that the guard reads and writes. Declared
 * here, like in Auth Service, so the guard and decorator stay unit-testable
 * and independent of Fastify's types.
 */
export interface AuthenticatedRequest {
  headers: { authorization?: string | string[] };
  /** Set by `AccessTokenGuard` after the access token has been verified. */
  user?: AuthenticatedUser;
}
