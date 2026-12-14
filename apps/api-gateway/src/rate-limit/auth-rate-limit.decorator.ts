import { type ExecutionContext, SetMetadata } from '@nestjs/common';

/** The rate-limited auth endpoints. Each has its own limit and counter. */
export const AUTH_RATE_LIMIT_ROUTES = [
  'login',
  'register',
  'refresh',
  'passwordResetRequest',
  'passwordResetVerify',
  'passwordResetComplete',
  'oauthStart',
  'adminCreate',
  'userProfileLookup',
] as const;
export type AuthRateLimitRoute = (typeof AUTH_RATE_LIMIT_ROUTES)[number];
export type RateLimitRoute = AuthRateLimitRoute | 'guestCatalog';

const AUTH_RATE_LIMIT_ROUTE_KEY = 'libris:auth-rate-limit-route';

/**
 * Marks a handler as rate limited under the given policy. Handlers without
 * this decorator (logout, me, oauth callback) are never limited.
 */
export const AuthRateLimit = (route: RateLimitRoute): MethodDecorator =>
  SetMetadata(AUTH_RATE_LIMIT_ROUTE_KEY, route);

/** Rate limit for public user profile lookups through the gateway. */
export const UserProfileRateLimit = (): MethodDecorator =>
  AuthRateLimit('userProfileLookup');

export function getAuthRateLimitRoute(
  context: ExecutionContext,
): RateLimitRoute | undefined {
  return Reflect.getMetadata(
    AUTH_RATE_LIMIT_ROUTE_KEY,
    context.getHandler(),
  ) as RateLimitRoute | undefined;
}
