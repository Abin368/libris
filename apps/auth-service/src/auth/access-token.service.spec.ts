import { JwtService } from '@nestjs/jwt';

import { AccessTokenService } from './access-token.service.js';
import type { AuthSettings } from './auth-settings.js';

const SECRET = 'unit-test-secret-that-is-at-least-32-characters-long';
const OTHER_SECRET = 'a-different-secret-that-is-also-32-characters-long';
const USER_ID = '0192f5a0-0000-7000-8000-000000000001';

describe('AccessTokenService', () => {
  // Independent JwtService used to inspect and forge tokens in the tests.
  const jwt = new JwtService();
  const settings = {
    jwtSecret: SECRET,
    accessTokenTtlSeconds: 900,
  } as AuthSettings;
  const service = new AccessTokenService(new JwtService(), settings);

  it('issues an HS256 token with only sub, jti, iat and exp', async () => {
    const { token, expiresIn } = await service.issue(USER_ID);

    const decoded = jwt.decode(token, { complete: true });
    expect(decoded.header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(Object.keys(decoded.payload).sort()).toEqual([
      'exp',
      'iat',
      'jti',
      'sub',
    ]);
    expect(expiresIn).toBe(900);
  });

  it('is signed with the configured secret and expires after the configured lifetime', async () => {
    const { token } = await service.issue(USER_ID);

    const claims = jwt.verify<{
      sub: string;
      jti: string;
      iat: number;
      exp: number;
    }>(token, { secret: SECRET, algorithms: ['HS256'] });
    expect(claims.sub).toBe(USER_ID);
    expect(claims.jti).toMatch(/^[0-9a-f-]{36}$/);
    expect(claims.exp - claims.iat).toBe(900);
    expect(() => jwt.verify(token, { secret: OTHER_SECRET })).toThrow();
  });

  it('gives every token a unique jti', async () => {
    const [a, b] = await Promise.all([
      service.issue(USER_ID),
      service.issue(USER_ID),
    ]);

    expect(jwt.decode(a.token).jti).not.toBe(jwt.decode(b.token).jti);
  });

  it('verifies its own tokens', async () => {
    const { token } = await service.issue(USER_ID);

    await expect(service.verify(token)).resolves.toMatchObject({
      sub: USER_ID,
    });
  });

  it('rejects tampered, foreign-signed, expired, unsigned and other-algorithm tokens', async () => {
    const { token } = await service.issue(USER_ID);
    const [header, payload, signature] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: 'someone-else', jti: 'x' }),
    ).toString('base64url');

    const rejected = [
      `${header}.${forgedPayload}.${signature}`,
      jwt.sign({}, { secret: OTHER_SECRET, subject: USER_ID }),
      jwt.sign({}, { secret: SECRET, subject: USER_ID, expiresIn: -10 }),
      `${header}.${payload}.`,
      jwt.sign({}, { secret: SECRET, subject: USER_ID, algorithm: 'HS512' }),
      'garbage',
    ];
    for (const candidate of rejected) {
      await expect(service.verify(candidate)).rejects.toThrow();
    }
  });
});
