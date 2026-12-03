import {
  createParamDecorator,
  type ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';

import type {
  AuthenticatedRequest,
  AuthenticatedUser,
} from './authenticated-user.js';

/** Resolves the user attached by the guard; exported for direct testing. */
export function currentUserFactory(
  _data: unknown,
  context: ExecutionContext,
): AuthenticatedUser {
  const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
  // Fail closed if used on a route the guard did not run for (e.g. @Public()).
  if (user === undefined) {
    throw new UnauthorizedException('Invalid or missing access token');
  }
  return user;
}

/** Injects the authenticated user taken from the verified access token. */
export const CurrentUser = createParamDecorator(currentUserFactory);
