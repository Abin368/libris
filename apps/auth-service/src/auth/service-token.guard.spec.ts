import { createPublicKey, generateKeyPairSync } from 'node:crypto';

import {
  type ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import type { AuthenticatedServiceRequest } from './authenticated-service.js';
import type { AuthSettings } from './auth-settings.js';
import {
  ADMINS_READ_PERMISSION,
  NOTIFICATION_SERVICE_ID,
  SERVICE_TOKEN_USE,
} from './service-auth.constants.js';
import { RequireServicePermission } from './service-permission.decorator.js';
import { ServiceTokenGuard } from './service-token.guard.js';
import { ServiceTokenService } from './service-token.service.js';

const { privateKey: servicePrivateKey } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
});
const servicePublicKey = createPublicKey(servicePrivateKey);
const { privateKey: userPrivateKey } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
});

const ISSUER = 'libris-auth';
const SERVICE_AUDIENCE = 'libris-internal';
const USER_AUDIENCE = 'libris-api';
const CLIENT_ID = 'notification-client-test';
const USER_ID = '0192f5a0-0000-7000-8000-000000000001';

class AdminDirectoryController {
  @RequireServicePermission(ADMINS_READ_PERMISSION)
  list() {}
}

describe('ServiceTokenGuard', () => {
  const settings = {
    jwtServicePrivateKey: servicePrivateKey,
    jwtServicePublicKey: servicePublicKey,
    jwtIssuer: ISSUER,
    jwtServiceAudience: SERVICE_AUDIENCE,
    serviceTokenTtlSeconds: 300,
  } as AuthSettings;
  const serviceTokens = new ServiceTokenService(new JwtService(), settings);
  const jwt = new JwtService();
  const guard = new ServiceTokenGuard(new Reflector(), serviceTokens);

  const contextFor = (
    request: AuthenticatedServiceRequest,
  ): ExecutionContext =>
    ({
      getHandler: () =>
        Object.getOwnPropertyDescriptor(
          AdminDirectoryController.prototype,
          'list',
        )?.value,
      getClass: () => AdminDirectoryController,
      switchToHttp: () => ({ getRequest: () => request }),
    }) as unknown as ExecutionContext;

  const requestWith = (authorization?: string) =>
    ({
      headers: authorization === undefined ? {} : { authorization },
    }) as AuthenticatedServiceRequest;

  const validServiceToken = async (permissions = [ADMINS_READ_PERMISSION]) =>
    (
      await serviceTokens.issue(NOTIFICATION_SERVICE_ID, CLIENT_ID, permissions)
    ).token;

  it('allows a valid service token with admins:read', async () => {
    const request = requestWith(`Bearer ${await validServiceToken()}`);

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.service).toEqual({
      id: NOTIFICATION_SERVICE_ID,
      clientId: CLIENT_ID,
      permissions: [ADMINS_READ_PERMISSION],
    });
  });

  it('rejects a normal USER JWT', async () => {
    const userToken = jwt.sign(
      { role: 'USER' },
      {
        privateKey: userPrivateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: USER_AUDIENCE,
        subject: USER_ID,
        jwtid: '0192f5a0-0000-7000-8000-0000000000bb',
        expiresIn: 900,
      },
    );

    await expect(
      guard.canActivate(contextFor(requestWith(`Bearer ${userToken}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an ADMIN user JWT', async () => {
    const adminToken = jwt.sign(
      { role: 'ADMIN' },
      {
        privateKey: userPrivateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: USER_AUDIENCE,
        subject: USER_ID,
        jwtid: '0192f5a0-0000-7000-8000-0000000000cc',
        expiresIn: 900,
      },
    );

    await expect(
      guard.canActivate(contextFor(requestWith(`Bearer ${adminToken}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an expired service JWT', async () => {
    const expired = jwt.sign(
      {
        client_id: CLIENT_ID,
        token_use: SERVICE_TOKEN_USE,
        permissions: [ADMINS_READ_PERMISSION],
      },
      {
        privateKey: servicePrivateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: SERVICE_AUDIENCE,
        subject: NOTIFICATION_SERVICE_ID,
        jwtid: '0192f5a0-0000-7000-8000-0000000000dd',
        expiresIn: -10,
      },
    );

    await expect(
      guard.canActivate(contextFor(requestWith(`Bearer ${expired}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects wrong issuer', async () => {
    const token = jwt.sign(
      {
        client_id: CLIENT_ID,
        token_use: SERVICE_TOKEN_USE,
        permissions: [ADMINS_READ_PERMISSION],
      },
      {
        privateKey: servicePrivateKey,
        algorithm: 'ES256',
        issuer: 'wrong-issuer',
        audience: SERVICE_AUDIENCE,
        subject: NOTIFICATION_SERVICE_ID,
        jwtid: '0192f5a0-0000-7000-8000-0000000000ee',
        expiresIn: 300,
      },
    );

    await expect(
      guard.canActivate(contextFor(requestWith(`Bearer ${token}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects wrong audience', async () => {
    const token = jwt.sign(
      {
        client_id: CLIENT_ID,
        token_use: SERVICE_TOKEN_USE,
        permissions: [ADMINS_READ_PERMISSION],
      },
      {
        privateKey: servicePrivateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: USER_AUDIENCE,
        subject: NOTIFICATION_SERVICE_ID,
        jwtid: '0192f5a0-0000-7000-8000-0000000000ff',
        expiresIn: 300,
      },
    );

    await expect(
      guard.canActivate(contextFor(requestWith(`Bearer ${token}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects wrong token_use', async () => {
    const token = jwt.sign(
      {
        client_id: CLIENT_ID,
        token_use: 'user',
        permissions: [ADMINS_READ_PERMISSION],
      },
      {
        privateKey: servicePrivateKey,
        algorithm: 'ES256',
        issuer: ISSUER,
        audience: SERVICE_AUDIENCE,
        subject: NOTIFICATION_SERVICE_ID,
        jwtid: '0192f5a0-0000-7000-8000-000000000011',
        expiresIn: 300,
      },
    );

    await expect(
      guard.canActivate(contextFor(requestWith(`Bearer ${token}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects missing admins:read permission', async () => {
    const token = await validServiceToken(['something:else']);
    const request = requestWith(`Bearer ${token}`);

    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
