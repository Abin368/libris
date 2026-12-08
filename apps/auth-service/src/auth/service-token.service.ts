import { randomUUID } from 'node:crypto';

import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { AuthSettings } from './auth-settings.js';
import { SERVICE_TOKEN_USE } from './service-auth.constants.js';

/** Claims carried by a short-lived service JWT. Never includes user roles. */
export interface ServiceTokenClaims {
  /** Registered service identity (e.g. notification-service). */
  sub: string;
  /** Configured OAuth client id for this service. */
  client_id: string;
  /** Must be `service`. */
  token_use: typeof SERVICE_TOKEN_USE;
  /** Server-assigned permissions; never caller-selected. */
  permissions: string[];
  jti: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface IssuedServiceToken {
  token: string;
  /** Lifetime in seconds. */
  expiresIn: number;
}

const ALGORITHM = 'ES256';

/** User-shaped UUID subjects must never appear on service tokens. */
const USER_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Signs and verifies ES256 service JWTs. Never logs tokens or claims. */
@Injectable()
export class ServiceTokenService {
  constructor(
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}

  async issue(
    serviceId: string,
    clientId: string,
    permissions: readonly string[],
  ): Promise<IssuedServiceToken> {
    const privateKey = this.settings.jwtServicePrivateKey;
    if (privateKey === null) {
      throw new ServiceUnavailableException(
        'Service authentication is not configured',
      );
    }
    if (USER_UUID_PATTERN.test(serviceId)) {
      throw new Error('Service subject must not be a user UUID');
    }

    const expiresIn = this.settings.serviceTokenTtlSeconds;
    const token = await this.jwt.signAsync(
      {
        client_id: clientId,
        token_use: SERVICE_TOKEN_USE,
        permissions: [...permissions],
      },
      {
        privateKey,
        algorithm: ALGORITHM,
        issuer: this.settings.jwtIssuer,
        audience: this.settings.jwtServiceAudience,
        subject: serviceId,
        jwtid: randomUUID(),
        expiresIn,
      },
    );
    return { token, expiresIn };
  }

  /**
   * Verifies signature, algorithm, issuer, audience, expiry and service claims.
   * Throws on any failure; callers map that to a generic 401.
   */
  async verify(token: string): Promise<ServiceTokenClaims> {
    const publicKey = this.settings.jwtServicePublicKey;
    if (publicKey === null) {
      throw new Error('Service authentication is not configured');
    }

    const claims = await this.jwt.verifyAsync<Record<string, unknown>>(token, {
      publicKey,
      algorithms: [ALGORITHM],
      issuer: this.settings.jwtIssuer,
      audience: this.settings.jwtServiceAudience,
    });

    const sub = claims.sub;
    if (typeof sub !== 'string' || sub.length === 0 || USER_UUID_PATTERN.test(sub)) {
      throw new Error('Invalid service subject');
    }

    if (claims.token_use !== SERVICE_TOKEN_USE) {
      throw new Error('Invalid token_use');
    }

    const clientId = claims.client_id;
    if (typeof clientId !== 'string' || clientId.length === 0) {
      throw new Error('Missing client_id');
    }

    const permissions = claims.permissions;
    if (
      !Array.isArray(permissions) ||
      permissions.length === 0 ||
      permissions.some((permission) => typeof permission !== 'string')
    ) {
      throw new Error('Invalid permissions');
    }

    if (typeof claims.jti !== 'string' || claims.jti.length === 0) {
      throw new Error('Missing jti');
    }
    if (typeof claims.iat !== 'number' || typeof claims.exp !== 'number') {
      throw new Error('Missing iat/exp');
    }

    // Service tokens must never carry user role claims.
    if ('role' in claims) {
      throw new Error('Service tokens must not include role');
    }

    return {
      sub,
      client_id: clientId,
      token_use: SERVICE_TOKEN_USE,
      permissions: permissions as string[],
      jti: claims.jti,
      iss: String(claims.iss),
      aud: String(claims.aud),
      iat: claims.iat,
      exp: claims.exp,
    };
  }
}
