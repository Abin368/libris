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
  /** Token issuer. */
  iss: string;
  /** Intended audience. */
  aud: string;
  iat: number;
  exp: number;
}

export interface IssuedAccessToken {
  token: string;
  /** Lifetime in seconds. */
  expiresIn: number;
}

// Pinned on both sign and verify so a token can never choose its own algorithm.
const ALGORITHM = 'ES256';

/** Signs and verifies short-lived ES256 JWT access tokens. Never logs tokens. */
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
        privateKey: this.settings.jwtPrivateKey,
        algorithm: ALGORITHM,
        issuer: this.settings.jwtIssuer,
        audience: this.settings.jwtAudience,
        subject: userId,
        jwtid: randomUUID(),
        expiresIn,
      },
    );
    return { token, expiresIn };
  }

  /** Verifies signature, algorithm, issuer, audience and expiry; throws when invalid. */
  verify(token: string): Promise<AccessTokenClaims> {
    return this.jwt.verifyAsync<AccessTokenClaims>(token, {
      publicKey: this.settings.jwtPublicKey,
      algorithms: [ALGORITHM],
      issuer: this.settings.jwtIssuer,
      audience: this.settings.jwtAudience,
    });
  }
}
