import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AuthenticatedRequest } from './authenticated-user.js';
import { Roles } from './roles.decorator.js';
import { RolesGuard } from './roles.guard.js';

class OpenController {
  handler() {}
}

class AdminController {
  @Roles('ADMIN')
  handler() {}
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  const contextFor = (
    request: AuthenticatedRequest,
    controller: new () => object,
  ): ExecutionContext =>
    ({
      getHandler: () =>
        (controller.prototype as Record<string, () => void>).handler,
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => request }),
    }) as unknown as ExecutionContext;

  it('allows routes without role metadata', () => {
    expect(
      guard.canActivate(
        contextFor(
          { headers: {}, user: { id: 'u1', role: 'USER' } },
          OpenController,
        ),
      ),
    ).toBe(true);
  });

  it('allows ADMIN on @Roles(ADMIN)', () => {
    expect(
      guard.canActivate(
        contextFor(
          { headers: {}, user: { id: 'u1', role: 'ADMIN' } },
          AdminController,
        ),
      ),
    ).toBe(true);
  });

  it('forbids USER on @Roles(ADMIN)', () => {
    expect(() =>
      guard.canActivate(
        contextFor(
          { headers: {}, user: { id: 'u1', role: 'USER' } },
          AdminController,
        ),
      ),
    ).toThrow(ForbiddenException);
  });

  it('forbids when no authenticated user is attached', () => {
    expect(() =>
      guard.canActivate(contextFor({ headers: {} }, AdminController)),
    ).toThrow(ForbiddenException);
  });
});
