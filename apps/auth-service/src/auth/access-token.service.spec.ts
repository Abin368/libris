import { createPublicKey, generateKeyPairSync } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';

import { AccessTokenService } from './access-token.service.js';
import type { AuthSettings } from './auth-settings.js';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const publicKey = createPublicKey(privateKey);
const { privateKey: otherPrivateKey, publicKey: otherPublicKey } =
  generateKeyPairSync('ec', { namedCurve: 'prime256v1' });

const ISSUER = 'libris-auth';
const AUDIENCE = 'libris-api';
const USER_ID = '0192f5a0-0000-7000-8000-000000000001';

describe('AccessTokenService', () => {
  // Independent JwtService used to inspect and forge tokens in the tests.
  const jwt = new JwtService();
  const settings = {
    jwtPrivateKey: privateKey,
    jwtPublicKey: publicKey,
    jwtIssuer: ISSUER,
    jwtAudience: AUDIENCE,
    accessTokenTtlSeconds: 900,
  } as AuthSettings;
  const service = new AccessTokenService(new JwtService(), settings);

  it('issues an ES256 token with sub, role, jti, iss, aud, iat and exp', async () => {
    const { token, expiresIn } = await service.issue(USER_ID, 'USER');

    const decoded = jwt.decode(token, { complete: true });
    expect(decoded.header).toEqual({ alg: 'ES256', typ: 'JWT' });
    expect(Object.keys(decoded.payload).sort()).toEqual([
      'aud',
      'exp',
      'iat',
      'iss',
      'jti',
      'role',
      'sub',
    ]);
    expect(decoded.payload.role).toBe('USER');
    expect(expiresIn).toBe(900);
  });

  it('is signed with the private key, verifies with the derived public key, and expires after the configured lifetime', async () => {
    const { token } = await service.issue(USER_ID, 'ADMIN');

    const claims = jwt.verify<{
      sub: string;
      role: string;
      jti: string;
      iss: string;
      aud: string;
      iat: number;
      exp: number;
    }>(token, {
      publicKey,
      algorithms: ['ES256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    expect(claims.sub).toBe(USER_ID);
    expect(claims.role).toBe('ADMIN');
    expect(claims.iss).toBe(ISSUER);
    expect(claims.aud).toBe(AUDIENCE);
    expect(claims.jti).toMatch(/^[0-9a-f-]{36}$/);
    expect(claims.exp - claims.iat).toBe(900);
    expect(() =>
      jwt.verify(token, { publicKey: otherPublicKey, algorithms: ['ES256'] }),
    ).toThrow();
  });

  it('gives every token a unique jti', async () => {
    const [a, b] = await Promise.all([
      service.issue(USER_ID, 'USER'),
      service.issue(USER_ID, 'USER'),
    ]);

    expect(jwt.decode(a.token).jti).not.toBe(jwt.decode(b.token).jti);
  });

  it('verifies its own tokens', async () => {
    const { token } = await service.issue(USER_ID, 'USER');

    await expect(service.verify(token)).resolves.toMatchObject({
      sub: USER_ID,
      role: 'USER',
      iss: ISSUER,
      aud: AUDIENCE,
    });
  });

  it('defaults missing role claims to USER for backward compatibility', async () => {
    const token = await jwt.signAsync(
      {},
      {
        privateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: AUDIENCE,
        subject: USER_ID,
        jwtid: '0192f5a0-0000-7000-8000-0000000000aa',
        expiresIn: 900,
      },
    );

    await expect(service.verify(token)).resolves.toMatchObject({
      sub: USER_ID,
      role: 'USER',
    });
  });

  it('continues to accept existing user JWTs that omit token_use', async () => {
    const { token } = await service.issue(USER_ID, 'USER');
    const claims = jwt.decode(token);
    expect(claims).not.toHaveProperty('token_use');

    await expect(service.verify(token)).resolves.toMatchObject({
      sub: USER_ID,
      role: 'USER',
    });
  });

  it('rejects tokens that carry token_use=service on the user path', async () => {
    const token = await jwt.signAsync(
      { role: 'USER', token_use: 'service' },
      {
        privateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: AUDIENCE,
        subject: USER_ID,
        jwtid: '0192f5a0-0000-7000-8000-0000000000bb',
        expiresIn: 900,
      },
    );

    await expect(service.verify(token)).rejects.toThrow(/service tokens/i);
  });

  it('rejects tampered, wrong-key, expired, unsigned, HS256, wrong-issuer and wrong-audience tokens', async () => {
    const { token } = await service.issue(USER_ID, 'USER');
    const [header, payload, signature] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: 'someone-else', jti: 'x' }),
    ).toString('base64url');
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });

    const rejected = [
      `${header}.${forgedPayload}.${signature}`,
      jwt.sign(
        {},
        {
          privateKey: otherPrivateKey,
          algorithm: 'ES256',
          issuer: ISSUER,
          audience: AUDIENCE,
          subject: USER_ID,
        },
      ),
      jwt.sign(
        {},
        {
          privateKey,
          algorithm: 'ES256',
          issuer: ISSUER,
          audience: AUDIENCE,
          subject: USER_ID,
          expiresIn: -10,
        },
      ),
      `${header}.${payload}.`,
      jwt.sign(
        {},
        {
          secret: 'a-symmetric-secret-that-must-not-be-accepted-here',
          algorithm: 'HS256',
          issuer: ISSUER,
          audience: AUDIENCE,
          subject: USER_ID,
        },
      ),
      // Classic algorithm-confusion attack: HS256 signed with the public key PEM.
      jwt.sign(
        {},
        {
          secret: publicKeyPem,
          algorithm: 'HS256',
          issuer: ISSUER,
          audience: AUDIENCE,
          subject: USER_ID,
        },
      ),
      jwt.sign(
        {},
        {
          privateKey,
          algorithm: 'ES256',
          issuer: 'wrong-issuer',
          audience: AUDIENCE,
          subject: USER_ID,
        },
      ),
      jwt.sign(
        {},
        {
          privateKey,
          algorithm: 'ES256',
          issuer: ISSUER,
          audience: 'wrong-audience',
          subject: USER_ID,
        },
      ),
      'garbage',
    ];
    for (const candidate of rejected) {
      await expect(service.verify(candidate)).rejects.toThrow();
    }
  });
});
