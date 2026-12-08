import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { AuthSettings } from './auth-settings.js';
import type { AuthenticatedUser } from './authenticated-user.js';

const ALGORITHM = 'ES256';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class AccessTokenVerifier {
  constructor(
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}

  async verify(token: string): Promise<AuthenticatedUser> {
    const claims = await this.jwt.verifyAsync<{
      sub?: unknown;
      exp?: unknown;
      token_use?: unknown;
    }>(token, {
      publicKey: this.settings.jwtPublicKey,
      algorithms: [ALGORITHM],
      issuer: this.settings.jwtIssuer,
      audience: this.settings.jwtAudience,
    });

    // Service tokens must never authenticate user-facing endpoints.
    if (claims.token_use === 'service') {
      throw new Error('Service tokens are not valid user access tokens');
    }

    if (typeof claims.exp !== 'number') {
      throw new Error('Token has no expiry');
    }
    const { sub } = claims;
    if (typeof sub !== 'string' || !UUID_PATTERN.test(sub)) {
      throw new Error('Token subject is not a UUID');
    }
    return { id: sub };
  }
}