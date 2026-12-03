import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';

import { currentUserFactory } from './current-user.decorator.js';

const contextFor = (request: object) =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

describe('CurrentUser', () => {
  it('returns the authenticated user attached to the request', () => {
    const user = {
      id: '0192f5a0-0000-7000-8000-000000000001',
      role: 'USER' as const,
    };

    expect(currentUserFactory(undefined, contextFor({ user }))).toBe(user);
  });

  it('is 401 when no user was attached (guard did not run)', () => {
    expect(() => currentUserFactory(undefined, contextFor({}))).toThrow(
      UnauthorizedException,
    );
  });

  it('ignores user ids supplied in the body, query, cookies or headers', () => {
    expect(() =>
      currentUserFactory(
        undefined,
        contextFor({
          body: { userId: 'x' },
          query: { userId: 'x' },
          cookies: { userId: 'x' },
          headers: { 'x-user-id': 'x' },
        }),
      ),
    ).toThrow(UnauthorizedException);
  });
});
