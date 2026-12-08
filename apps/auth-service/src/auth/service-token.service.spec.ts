import { createPublicKey, generateKeyPairSync } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';

import type { AuthSettings } from './auth-settings.js';
import {
  ADMINS_READ_PERMISSION,
  NOTIFICATION_SERVICE_ID,
  SERVICE_TOKEN_USE,
} from './service-auth.constants.js';
import { ServiceTokenService } from './service-token.service.js';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const publicKey = createPublicKey(privateKey);
const { privateKey: otherPrivateKey, publicKey: otherPublicKey } =
  generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const { privateKey: userPrivateKey } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
});

const ISSUER = 'libris-auth';
const AUDIENCE = 'libris-internal';
const CLIENT_ID = 'notification-client-test';

describe('ServiceTokenService', () => {
  const jwt = new JwtService();
  const settings = {
    jwtServicePrivateKey: privateKey,
    jwtServicePublicKey: publicKey,
    jwtIssuer: ISSUER,
    jwtServiceAudience: AUDIENCE,
    serviceTokenTtlSeconds: 300,
  } as AuthSettings;
  const service = new ServiceTokenService(new JwtService(), settings);

  it('issues an ES256 service token with required claims and no role', async () => {
    const { token, expiresIn } = await service.issue(
      NOTIFICATION_SERVICE_ID,
      CLIENT_ID,
      [ADMINS_READ_PERMISSION],
    );

    const decoded = jwt.decode(token, { complete: true });
    expect(decoded.header).toEqual({ alg: 'ES256', typ: 'JWT' });
    expect(Object.keys(decoded.payload).sort()).toEqual([
      'aud',
      'client_id',
      'exp',
      'iat',
      'iss',
      'jti',
      'permissions',
      'sub',
      'token_use',
    ]);
    expect(decoded.payload.sub).toBe(NOTIFICATION_SERVICE_ID);
    expect(decoded.payload.client_id).toBe(CLIENT_ID);
    expect(decoded.payload.token_use).toBe(SERVICE_TOKEN_USE);
    expect(decoded.payload.permissions).toEqual([ADMINS_READ_PERMISSION]);
    expect(decoded.payload).not.toHaveProperty('role');
    expect(expiresIn).toBe(300);
  });

  it('verifies its own tokens', async () => {
    const { token } = await service.issue(NOTIFICATION_SERVICE_ID, CLIENT_ID, [
      ADMINS_READ_PERMISSION,
    ]);

    await expect(service.verify(token)).resolves.toMatchObject({
      sub: NOTIFICATION_SERVICE_ID,
      client_id: CLIENT_ID,
      token_use: SERVICE_TOKEN_USE,
      permissions: [ADMINS_READ_PERMISSION],
      iss: ISSUER,
      aud: AUDIENCE,
    });
  });

  it('rejects user UUID subjects on issue', async () => {
    await expect(
      service.issue(
        '0192f5a0-0000-7000-8000-000000000001',
        CLIENT_ID,
        [ADMINS_READ_PERMISSION],
      ),
    ).rejects.toThrow(/user UUID/i);
  });

  it('rejects expired, wrong-issuer, wrong-audience, wrong token_use, missing permission claims, and user keys', async () => {
    const base = {
      privateKey,
      algorithm: 'ES256' as const,
      issuer: ISSUER,
      audience: AUDIENCE,
      subject: NOTIFICATION_SERVICE_ID,
      jwtid: '0192f5a0-0000-7000-8000-0000000000aa',
    };

    const rejected = [
      jwt.sign(
        {
          client_id: CLIENT_ID,
          token_use: SERVICE_TOKEN_USE,
          permissions: [ADMINS_READ_PERMISSION],
        },
        { ...base, expiresIn: -10 },
      ),
      jwt.sign(
        {
          client_id: CLIENT_ID,
          token_use: SERVICE_TOKEN_USE,
          permissions: [ADMINS_READ_PERMISSION],
        },
        { ...base, issuer: 'wrong-issuer' },
      ),
      jwt.sign(
        {
          client_id: CLIENT_ID,
          token_use: SERVICE_TOKEN_USE,
          permissions: [ADMINS_READ_PERMISSION],
        },
        { ...base, audience: 'libris-api' },
      ),
      jwt.sign(
        {
          client_id: CLIENT_ID,
          token_use: 'user',
          permissions: [ADMINS_READ_PERMISSION],
        },
        base,
      ),
      jwt.sign(
        {
          client_id: CLIENT_ID,
          token_use: SERVICE_TOKEN_USE,
          permissions: [],
        },
        base,
      ),
      jwt.sign(
        {
          client_id: CLIENT_ID,
          token_use: SERVICE_TOKEN_USE,
          permissions: [ADMINS_READ_PERMISSION],
          role: 'ADMIN',
        },
        base,
      ),
      jwt.sign(
        {
          client_id: CLIENT_ID,
          token_use: SERVICE_TOKEN_USE,
          permissions: [ADMINS_READ_PERMISSION],
        },
        {
          ...base,
          privateKey: otherPrivateKey,
        },
      ),
      jwt.sign(
        {
          client_id: CLIENT_ID,
          token_use: SERVICE_TOKEN_USE,
          permissions: [ADMINS_READ_PERMISSION],
        },
        {
          ...base,
          privateKey: userPrivateKey,
          subject: '0192f5a0-0000-7000-8000-000000000001',
        },
      ),
    ];

    for (const token of rejected) {
      await expect(service.verify(token)).rejects.toThrow();
    }

    expect(() =>
      jwt.verify(rejected[0], {
        publicKey: otherPublicKey,
        algorithms: ['ES256'],
      }),
    ).toThrow();
  });
});
