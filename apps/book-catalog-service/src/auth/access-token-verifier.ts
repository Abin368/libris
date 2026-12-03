import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { AuthSettings } from './auth-settings.js';
import type { AuthenticatedUser } from './authenticated-user.js';
import { isUserRole } from './user-role.js';

// Pinned so a token can never choose its own algorithm (no `none`, no HS256
// confusion attack using the public key as an HMAC secret).
const ALGORITHM = 'ES256';

// Any UUID version (Auth Service issues v7 IDs), canonical hyphenated form.
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Verifies ES256 access tokens issued by Auth Service, locally, with the
 * configured public key. Verify-only: there is no signing here. Throws on any
 * invalid token; it never logs tokens or claims.
 */
@Injectable()
export class AccessTokenVerifier {
  constructor(
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}

  /**
   * Checks signature, algorithm, issuer, audience and expiry, then requires a
   * UUID `sub`. Returns the identity the token proves.
   */
  async verify(token: string): Promise<AuthenticatedUser> {
    const claims = await this.jwt.verifyAsync<{
      sub?: unknown;
      exp?: unknown;
      role?: unknown;
    }>(token, {
      publicKey: this.settings.jwtPublicKey,
      algorithms: [ALGORITHM],
      issuer: this.settings.jwtIssuer,
      audience: this.settings.jwtAudience,
    });

    // jsonwebtoken only checks `exp` when present; tokens must always expire.
    if (typeof claims.exp !== 'number') {
      throw new Error('Token has no expiry');
    }
    const { sub } = claims;
    if (typeof sub !== 'string' || !UUID_PATTERN.test(sub)) {
      throw new Error('Token subject is not a UUID');
    }
    // Older tokens may omit role; treat them as USER for compatibility.
    const role = isUserRole(claims.role) ? claims.role : 'USER';
    return { id: sub, role };
  }
}
