import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { AuthSettings } from './auth-settings.js';

/** Claims carried by an access token: the minimum needed to identify a caller. */
export interface AccessTokenClaims {
  /** User ID. */
  sub: string;
  /** Unique token ID. */
  jti: string;
  iat: number;
  exp: number;
}

export interface IssuedAccessToken {
  token: string;
  /** Lifetime in seconds. */
  expiresIn: number;
}

// Pinned on both sign and verify so a token can never choose its own algorithm.
const ALGORITHM = 'HS256';

/** Signs and verifies short-lived JWT access tokens. Never logs tokens. */
@Injectable()
export class AccessTokenService {
  constructor(
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}

  async issue(userId: string): Promise<IssuedAccessToken> {
    const expiresIn = this.settings.accessTokenTtlSeconds;
    const token = await this.jwt.signAsync(
      {},
      {
        secret: this.settings.jwtSecret,
        algorithm: ALGORITHM,
        subject: userId,
        jwtid: randomUUID(),
        expiresIn,
      },
    );
    return { token, expiresIn };
  }

  /** Verifies signature, algorithm and expiry; throws when invalid. */
  verify(token: string): Promise<AccessTokenClaims> {
    return this.jwt.verifyAsync<AccessTokenClaims>(token, {
      secret: this.settings.jwtSecret,
      algorithms: [ALGORITHM],
    });
  }
}
