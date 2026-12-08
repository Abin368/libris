import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Inject,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  INTERNAL_AUTH_MODE_KEY,
  IS_INTERNAL_CONTROLLER_KEY,
  type InternalAuthMode,
} from './internal-auth.decorator.js';

/**
 * Defence-in-depth for `/internal/*` controllers: every handler must declare
 * an explicit internal auth mode. Prevents a forgotten decorator from leaving
 * an internal endpoint publicly reachable via `@Public()` alone.
 *
 * Does not authenticate callers; client credentials and ServiceTokenGuard do.
 */
@Injectable()
export class InternalRouteGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isInternal = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_INTERNAL_CONTROLLER_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isInternal !== true) {
      return true;
    }

    const mode = this.reflector.getAllAndOverride<InternalAuthMode | undefined>(
      INTERNAL_AUTH_MODE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (mode !== 'client_credentials' && mode !== 'service_token') {
      throw new UnauthorizedException(
        'Internal route is missing authorization configuration',
      );
    }

    return true;
  }
}
