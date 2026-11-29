import { type ExecutionContext, SetMetadata } from '@nestjs/common';

/** The rate-limited auth endpoints. Each has its own limit and counter. */
export const AUTH_RATE_LIMIT_ROUTES = ['login', 'register', 'refresh'] as const;
export type AuthRateLimitRoute = (typeof AUTH_RATE_LIMIT_ROUTES)[number];

const AUTH_RATE_LIMIT_ROUTE_KEY = 'libris:auth-rate-limit-route';

/**
 * Marks a handler as rate limited under the given policy. Handlers without
 * this decorator (logout, me) are never limited.
 */
export const AuthRateLimit = (route: AuthRateLimitRoute): MethodDecorator =>
  SetMetadata(AUTH_RATE_LIMIT_ROUTE_KEY, route);

export function getAuthRateLimitRoute(
  context: ExecutionContext,
): AuthRateLimitRoute | undefined {
  return Reflect.getMetadata(
    AUTH_RATE_LIMIT_ROUTE_KEY,
    context.getHandler(),
  ) as AuthRateLimitRoute | undefined;
}
