import {
  type ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  INTERNAL_AUTH_MODE_KEY,
  IS_INTERNAL_CONTROLLER_KEY,
} from './internal-auth.decorator.js';
import { InternalRouteGuard } from './internal-route.guard.js';

function contextWith(
  reflectorValues: Record<string, unknown>,
): { guard: InternalRouteGuard; context: ExecutionContext } {
  const reflector = {
    getAllAndOverride: (key: string) => reflectorValues[key],
  } as Reflector;
  const guard = new InternalRouteGuard(reflector);
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
  } as ExecutionContext;
  return { guard, context };
}

describe('InternalRouteGuard', () => {
  it('allows non-internal controllers', () => {
    const { guard, context } = contextWith({});
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows internal handlers that declare client_credentials mode', () => {
    const { guard, context } = contextWith({
      [IS_INTERNAL_CONTROLLER_KEY]: true,
      [INTERNAL_AUTH_MODE_KEY]: 'client_credentials',
    });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows internal handlers that declare service_token mode', () => {
    const { guard, context } = contextWith({
      [IS_INTERNAL_CONTROLLER_KEY]: true,
      [INTERNAL_AUTH_MODE_KEY]: 'service_token',
    });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects internal handlers missing an auth mode (bare Public footgun)', () => {
    const { guard, context } = contextWith({
      [IS_INTERNAL_CONTROLLER_KEY]: true,
    });
    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(context)).toThrow(
      /missing authorization configuration/i,
    );
  });
});
