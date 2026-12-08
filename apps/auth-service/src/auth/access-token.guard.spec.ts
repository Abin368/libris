import { createPublicKey, generateKeyPairSync } from 'node:crypto';

import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import { AccessTokenGuard } from './access-token.guard.js';
import { AccessTokenService } from './access-token.service.js';
import type { AuthSettings } from './auth-settings.js';
import type { AuthenticatedRequest } from './authenticated-user.js';
import { Public } from './public.decorator.js';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const publicKey = createPublicKey(privateKey);
const { privateKey: otherPrivateKey } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
});

const ISSUER = 'libris-auth';
const AUDIENCE = 'libris-api';
const USER_ID = '0192f5a0-0000-7000-8000-000000000001';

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
  // Real token service: the guard must rely on it for all verification.
  const settings = {
    jwtPrivateKey: privateKey,
    jwtPublicKey: publicKey,
    jwtIssuer: ISSUER,
    jwtAudience: AUDIENCE,
    accessTokenTtlSeconds: 900,
  } as AuthSettings;
  const accessTokens = new AccessTokenService(new JwtService(), settings);
  const jwt = new JwtService();
  const guard = new AccessTokenGuard(new Reflector(), accessTokens);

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

  const validToken = async () =>
    (await accessTokens.issue(USER_ID, 'USER')).token;

  it('allows a valid token and attaches the verified user id and role', async () => {
    const request = requestWith(`Bearer ${await validToken()}`);

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);

    expect(request.user).toEqual({ id: USER_ID, role: 'USER' });
  });

  it('rejects a service token on user-protected endpoints', async () => {
    const serviceToken = jwt.sign(
      { role: 'USER', token_use: 'service' },
      {
        privateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: AUDIENCE,
        subject: USER_ID,
        jwtid: '0192f5a0-0000-7000-8000-0000000000ef',
        expiresIn: 300,
      },
    );

    await expect(
      guard.canActivate(contextFor(requestWith(`Bearer ${serviceToken}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches ADMIN when the token carries that role', async () => {
    const token = (await accessTokens.issue(USER_ID, 'ADMIN')).token;
    const request = requestWith(`Bearer ${token}`);

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.user).toEqual({ id: USER_ID, role: 'ADMIN' });
  });

  it('accepts a case-insensitive Bearer scheme', async () => {
    const request = requestWith(`bearer ${await validToken()}`);

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.user?.id).toBe(USER_ID);
  });

  it('verifies through AccessTokenService', async () => {
    const verify = vi.spyOn(accessTokens, 'verify');
    const token = await validToken();

    await guard.canActivate(contextFor(requestWith(`Bearer ${token}`)));

    expect(verify).toHaveBeenCalledExactlyOnceWith(token);
    verify.mockRestore();
  });

  it('never takes the user id from the body or query', async () => {
    const request = {
      ...requestWith(`Bearer ${await validToken()}`),
      body: { userId: 'attacker', id: 'attacker', sub: 'attacker' },
      query: { userId: 'attacker' },
    };

    await guard.canActivate(contextFor(request));

    expect(request.user).toEqual({ id: USER_ID, role: 'USER' });
  });

  it('rejects a missing Authorization header', async () => {
    const request = requestWith();

    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(request.user).toBeUndefined();
  });

  it.each([
    ['an empty header', ''],
    ['no scheme', 'sometoken'],
    ['the Basic scheme', 'Basic dXNlcjpwYXNz'],
    ['Bearer without a token', 'Bearer'],
    ['Bearer with only a space', 'Bearer '],
    ['two spaces', 'Bearer  token'],
    ['a token with spaces', 'Bearer a b'],
    ['a prefixed scheme', 'XBearer token'],
    ['a repeated (array) header', ['Bearer a.b.c', 'Bearer d.e.f']],
  ])('rejects a malformed header: %s', async (_name, header) => {
    const request = requestWith(header as string | string[]);

    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(request.user).toBeUndefined();
  });

  it('rejects a token that is not a JWT', async () => {
    const request = requestWith('Bearer not-a-jwt');

    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a token with an invalid signature', async () => {
    const forged = jwt.sign(
      {},
      {
        privateKey: otherPrivateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: AUDIENCE,
        subject: USER_ID,
      },
    );
    const [header, payload] = (await validToken()).split('.');
    const tampered = `${header}.${payload}.${forged.split('.')[2]}`;

    for (const token of [forged, tampered]) {
      await expect(
        guard.canActivate(contextFor(requestWith(`Bearer ${token}`))),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
  });

  it('rejects an expired token', async () => {
    const expired = jwt.sign(
      {},
      {
        privateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: AUDIENCE,
        subject: USER_ID,
        expiresIn: -10,
      },
    );

    await expect(
      guard.canActivate(contextFor(requestWith(`Bearer ${expired}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects unsigned and HS256 tokens', async () => {
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
    const hs256 = jwt.sign(
      {},
      {
        secret: 'a-symmetric-secret-of-at-least-thirty-two-characters',
        algorithm: 'HS256',
        issuer: ISSUER,
        audience: AUDIENCE,
        subject: USER_ID,
      },
    );
    const hs256WithPublicKey = jwt.sign(
      {},
      {
        secret: publicKeyPem,
        algorithm: 'HS256',
        issuer: ISSUER,
        audience: AUDIENCE,
        subject: USER_ID,
      },
    );
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(
      JSON.stringify({ sub: USER_ID, iss: ISSUER, aud: AUDIENCE }),
    ).toString('base64url')}.`;

    for (const token of [hs256, hs256WithPublicKey, none]) {
      await expect(
        guard.canActivate(contextFor(requestWith(`Bearer ${token}`))),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
  });

  it('rejects tokens with an incorrect issuer or audience', async () => {
    const wrongIssuer = jwt.sign(
      {},
      {
        privateKey,
        algorithm: 'ES256',
        issuer: 'wrong-issuer',
        audience: AUDIENCE,
        subject: USER_ID,
      },
    );
    const wrongAudience = jwt.sign(
      {},
      {
        privateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: 'wrong-audience',
        subject: USER_ID,
      },
    );

    for (const token of [wrongIssuer, wrongAudience]) {
      await expect(
        guard.canActivate(contextFor(requestWith(`Bearer ${token}`))),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
  });

  it('rejects a validly signed token without a subject', async () => {
    const noSubject = jwt.sign(
      {},
      {
        privateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: AUDIENCE,
      },
    );

    await expect(
      guard.canActivate(contextFor(requestWith(`Bearer ${noSubject}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('uses one generic message that reveals neither the token nor the reason', async () => {
    const expired = jwt.sign(
      {},
      {
        privateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: AUDIENCE,
        subject: USER_ID,
        expiresIn: -10,
      },
    );
    const messages = new Set<string>();

    for (const header of [undefined, 'Basic x', `Bearer ${expired}`]) {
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
    const token = await validToken();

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
      const verify = vi.spyOn(accessTokens, 'verify');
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
