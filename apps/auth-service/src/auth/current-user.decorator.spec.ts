import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';

import { currentUserFactory } from './current-user.decorator.js';

const contextFor = (request: object) =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

describe('CurrentUser', () => {
  it('returns the authenticated user attached to the request', () => {
    const user = { id: 'user-1', role: 'USER' as const };

    expect(currentUserFactory(undefined, contextFor({ user }))).toBe(user);
  });

  it('is 401 when no user was attached (guard did not run)', () => {
    expect(() => currentUserFactory(undefined, contextFor({}))).toThrow(
      UnauthorizedException,
    );
  });

  it('ignores user ids supplied in the body or query', () => {
    expect(() =>
      currentUserFactory(
        undefined,
        contextFor({ body: { userId: 'x' }, query: { userId: 'x' } }),
      ),
    ).toThrow(UnauthorizedException);
  });
});
