import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  type EnvironmentVariables,
  normalizePemKey,
} from '../config/env.validation.js';

/** Options shared by `Set-Cookie` and its clearing counterpart. */
export interface RefreshCookieOptions {
  readonly httpOnly: true;
  readonly secure: boolean;
  readonly sameSite: 'strict';
  readonly path: string;
}

/**
 * Typed, read-once view of the authentication settings in the validated
 * environment, so no other class touches raw configuration keys.
 */
@Injectable()
export class AuthSettings {
  readonly jwtPrivateKey: KeyObject;
  readonly jwtPublicKey: KeyObject;
  readonly jwtIssuer: string;
  readonly jwtAudience: string;
  readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlSeconds: number;
  readonly refreshCookieName = 'refresh_token';
  readonly refreshCookieOptions: RefreshCookieOptions;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    const privateKeyPem = normalizePemKey(
      config.get('JWT_ACCESS_PRIVATE_KEY', { infer: true }),
    );
    this.jwtPrivateKey = createPrivateKey({
      key: privateKeyPem,
      format: 'pem',
    });
    this.jwtPublicKey = createPublicKey(this.jwtPrivateKey);
    this.jwtIssuer = config.get('JWT_ISSUER', { infer: true });
    this.jwtAudience = config.get('JWT_AUDIENCE', { infer: true });
    this.accessTokenTtlSeconds = config.get('JWT_ACCESS_TTL_SECONDS', {
      infer: true,
    });
    this.refreshTokenTtlSeconds = config.get('REFRESH_TOKEN_TTL_SECONDS', {
      infer: true,
    });
    this.refreshCookieOptions = {
      // Not readable from JavaScript, so XSS cannot steal the refresh token.
      httpOnly: true,
      // Only sent over HTTPS in production (plain HTTP is allowed locally).
      secure: config.get('NODE_ENV', { infer: true }) === 'production',
      // The cookie is only needed for same-site calls to /auth/refresh and
      // /auth/logout, so cross-site requests never carry it (CSRF defence).
      sameSite: 'strict',
      path: config.get('REFRESH_COOKIE_PATH', { infer: true }),
    };
  }
}
