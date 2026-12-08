import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { AuthSettings } from './auth-settings.js';
import { isUserRole, type UserRole } from './user-role.js';

/** Claims carried by an access token: the minimum needed to identify a caller. */
export interface AccessTokenClaims {
  /** User ID. */
  sub: string;
  /** Authorization role. */
  role: UserRole;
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

  async issue(userId: string, role: UserRole): Promise<IssuedAccessToken> {
    const expiresIn = this.settings.accessTokenTtlSeconds;
    const token = await this.jwt.signAsync(
      { role },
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
  async verify(token: string): Promise<AccessTokenClaims> {
    const claims = await this.jwt.verifyAsync<
      Omit<AccessTokenClaims, 'role'> & {
        role?: unknown;
        token_use?: unknown;
      }
    >(token, {
      publicKey: this.settings.jwtPublicKey,
      algorithms: [ALGORITHM],
      issuer: this.settings.jwtIssuer,
      audience: this.settings.jwtAudience,
    });

    // Service tokens must never be accepted on user authentication paths.
    // Existing user tokens omit `token_use` and continue to work.
    if (claims.token_use === 'service') {
      throw new Error('Service tokens are not valid user access tokens');
    }

    // Older tokens may omit role; treat them as USER for compatibility.
    const role = isUserRole(claims.role) ? claims.role : 'USER';
    return { ...claims, role };
  }
}
