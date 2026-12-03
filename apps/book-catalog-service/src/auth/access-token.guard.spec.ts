import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import {
  generateTestKeyPair,
  signHs256Token,
  signTestToken,
  TEST_AUDIENCE,
  TEST_ISSUER,
  TEST_USER_ID,
  unsignedToken,
} from '../../test/support/jwt-test-keys.js';
import { AccessTokenGuard } from './access-token.guard.js';
import { AccessTokenVerifier } from './access-token-verifier.js';
import type { AuthSettings } from './auth-settings.js';
import type { AuthenticatedRequest } from './authenticated-user.js';
import { Public } from './public.decorator.js';

const signing = generateTestKeyPair();
const other = generateTestKeyPair();

class ProtectedController {
  handler() {}
}

@Public()
class PublicController {
  handler() {}
}

class MixedController {
  @Public()
  open() {}

  closed() {}
}

describe('AccessTokenGuard', () => {
  // Real verifier: the guard must rely on it for all verification.
  const settings = {
    jwtPublicKey: signing.publicKey,
    jwtIssuer: TEST_ISSUER,
    jwtAudience: TEST_AUDIENCE,
  } as AuthSettings;
  const verifier = new AccessTokenVerifier(new JwtService(), settings);
  const guard = new AccessTokenGuard(new Reflector(), verifier);

  const contextFor = (
    request: AuthenticatedRequest,
    controller: new () => object = ProtectedController,
    handlerName = 'handler',
  ): ExecutionContext =>
    ({
      getHandler: () =>
        (controller.prototype as Record<string, () => void>)[handlerName],
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => request }),
    }) as unknown as ExecutionContext;

  const requestWith = (authorization?: string | string[]) =>
    ({
      headers: authorization === undefined ? {} : { authorization },
    }) as AuthenticatedRequest;

  const sign = (options?: Parameters<typeof signTestToken>[1]) =>
    signTestToken(signing.privateKey, options);

  const expectRejected = async (request: AuthenticatedRequest) => {
    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(request.user).toBeUndefined();
  };

  it('allows a valid token and attaches the verified user id and role', async () => {
    const request = requestWith(`Bearer ${sign()}`);

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);

    expect(request.user).toEqual({ id: TEST_USER_ID, role: 'USER' });
  });

  it('attaches ADMIN when the token carries that role', async () => {
    const request = requestWith(`Bearer ${sign({ role: 'ADMIN' })}`);

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.user).toEqual({ id: TEST_USER_ID, role: 'ADMIN' });
  });

  it('accepts a case-insensitive Bearer scheme', async () => {
    const request = requestWith(`bearer ${sign()}`);

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.user?.id).toBe(TEST_USER_ID);
  });

  it('verifies through AccessTokenVerifier', async () => {
    const verify = vi.spyOn(verifier, 'verify');
    const token = sign();

    await guard.canActivate(contextFor(requestWith(`Bearer ${token}`)));

    expect(verify).toHaveBeenCalledExactlyOnceWith(token);
    verify.mockRestore();
  });

  it('rejects a missing Authorization header', async () => {
    await expectRejected(requestWith());
  });

  it.each([
    ['an empty header', ''],
    ['the Basic scheme', 'Basic dXNlcjpwYXNz'],
    ['no scheme', 'sometoken'],
    ['Bearer without a token', 'Bearer'],
    ['Bearer with an empty token', 'Bearer '],
    ['a token containing a space', 'Bearer a b'],
    ['two spaces after Bearer', 'Bearer  token'],
    ['a leading space', ' Bearer token'],
    ['a trailing space', 'Bearer token '],
    ['a tab separator', 'Bearer\ttoken'],
    ['a token that is not a JWT', 'Bearer not-a-jwt'],
  ])('rejects a malformed header: %s', async (_name, header) => {
    await expectRejected(requestWith(header));
  });

  it('rejects an array-valued Authorization header, even with a valid token', async () => {
    const token = sign();

    await expectRejected(requestWith([`Bearer ${token}`]));
    await expectRejected(requestWith([`Bearer ${token}`, `Bearer ${token}`]));
  });

  it('rejects an expired token', async () => {
    await expectRejected(requestWith(`Bearer ${sign({ expiresIn: -10 })}`));
  });

  it('rejects a token signed with the wrong key', async () => {
    await expectRejected(
      requestWith(`Bearer ${signTestToken(other.privateKey)}`),
    );
  });

  it('rejects HS256 tokens, including one signed with the public key', async () => {
    await expectRejected(
      requestWith(`Bearer ${signHs256Token('a-shared-secret-of-some-length')}`),
    );
    await expectRejected(
      requestWith(`Bearer ${signHs256Token(signing.publicKeyPem)}`),
    );
  });

  it('rejects an alg none token', async () => {
    await expectRejected(requestWith(`Bearer ${unsignedToken()}`));
  });

  it('rejects an incorrect issuer or audience', async () => {
    await expectRejected(
      requestWith(`Bearer ${sign({ issuer: 'wrong-issuer' })}`),
    );
    await expectRejected(
      requestWith(`Bearer ${sign({ audience: 'wrong-audience' })}`),
    );
  });

  it('rejects a validly signed token without a subject', async () => {
    await expectRejected(requestWith(`Bearer ${sign({ subject: null })}`));
  });

  it('rejects a validly signed token whose subject is not a UUID', async () => {
    await expectRejected(
      requestWith(`Bearer ${sign({ subject: 'someone-else' })}`),
    );
  });

  it('ignores identity supplied anywhere but the verified token', async () => {
    const request = {
      headers: {
        authorization: `Bearer ${sign()}`,
        'x-user-id': 'attacker',
        'x-forwarded-user': 'attacker',
        'x-auth-user-id': 'attacker',
      },
      query: { userId: 'attacker', id: 'attacker', sub: 'attacker' },
      body: { userId: 'attacker', id: 'attacker', sub: 'attacker' },
      cookies: { userId: 'attacker', access_token: 'attacker' },
      user: undefined,
    } as unknown as AuthenticatedRequest;

    await guard.canActivate(contextFor(request));

    expect(request.user).toEqual({ id: TEST_USER_ID, role: 'USER' });
  });

  it('does not read the token from a query parameter, body or cookie', async () => {
    const token = sign();
    const request = {
      headers: {},
      query: { access_token: token },
      body: { access_token: token },
      cookies: { access_token: token },
      user: undefined,
    } as unknown as AuthenticatedRequest;

    await expectRejected(request);
  });

  it('does not trust a pre-set request.user when verification fails', async () => {
    const request = {
      headers: {},
      user: { id: TEST_USER_ID },
    } as unknown as AuthenticatedRequest;

    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('uses one generic message that reveals neither the token nor the reason', async () => {
    const messages = new Set<string>();
    const headers = [
      undefined,
      'Basic x',
      `Bearer ${sign({ expiresIn: -10 })}`,
      `Bearer ${sign({ audience: 'wrong-audience' })}`,
      `Bearer ${sign({ subject: 'nope' })}`,
    ];

    for (const header of headers) {
      try {
        await guard.canActivate(contextFor(requestWith(header)));
      } catch (error) {
        messages.add((error as UnauthorizedException).message);
      }
    }

    expect([...messages]).toEqual(['Invalid or missing access token']);
  });

  it('does not log tokens or claims', async () => {
    const spies = (['log', 'error', 'warn', 'info', 'debug'] as const).map(
      (method) => vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const token = sign();

    await guard.canActivate(contextFor(requestWith(`Bearer ${token}`)));
    await guard
      .canActivate(contextFor(requestWith(`Bearer ${token}x`)))
      .catch(() => undefined);

    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });

  describe('public routes', () => {
    it('lets a @Public() handler through without a token and without verifying', async () => {
      const verify = vi.spyOn(verifier, 'verify');
      const request = requestWith();

      await expect(
        guard.canActivate(contextFor(request, MixedController, 'open')),
      ).resolves.toBe(true);

      expect(verify).not.toHaveBeenCalled();
      expect(request.user).toBeUndefined();
      verify.mockRestore();
    });

    it('lets a @Public() controller through', async () => {
      await expect(
        guard.canActivate(contextFor(requestWith(), PublicController)),
      ).resolves.toBe(true);
    });

    it('still protects other handlers of the same controller', async () => {
      await expect(
        guard.canActivate(contextFor(requestWith(), MixedController, 'closed')),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('protects routes by default', async () => {
      await expect(
        guard.canActivate(contextFor(requestWith())),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
