import { createHash, timingSafeEqual } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import {
  AuthSettings,
  type ServiceClientConfig,
} from './auth-settings.js';

const INVALID_CLIENT_MESSAGE = 'Invalid client credentials';

/**
 * Validates OAuth client-credentials against environment-configured clients.
 * Auth Service alone decides service identity and permissions from trusted
 * configuration; callers cannot select identity or request arbitrary scopes.
 */
@Injectable()
export class ServiceClientCredentialsService {
  constructor(@Inject(AuthSettings) private readonly settings: AuthSettings) {}

  /**
   * Returns the matching client config, or `null` for unknown/invalid secrets.
   * Always performs a constant-time hash comparison to reduce timing leaks.
   */
  authenticate(
    clientId: string,
    clientSecret: string,
  ): ServiceClientConfig | null {
    if (!this.settings.s2sEnabled) {
      this.dummyCompare(clientSecret);
      return null;
    }

    const presentedHash = createHash('sha256')
      .update(clientSecret, 'utf8')
      .digest();

    const match = this.settings.s2sClients.find(
      (client) => client.clientId === clientId,
    );
    if (match === undefined) {
      // Keep work roughly constant for unknown client ids.
      timingSafeEqual(presentedHash, presentedHash);
      return null;
    }

    let expected: Buffer;
    try {
      expected = Buffer.from(match.clientSecretHash, 'hex');
    } catch {
      return null;
    }
    if (expected.length !== presentedHash.length) {
      timingSafeEqual(presentedHash, presentedHash);
      return null;
    }
    if (!timingSafeEqual(presentedHash, expected)) {
      return null;
    }
    return match;
  }

  /** Generic error message shared by token endpoint responses. */
  invalidCredentialsMessage(): string {
    return INVALID_CLIENT_MESSAGE;
  }

  private dummyCompare(clientSecret: string): void {
    const presentedHash = createHash('sha256')
      .update(clientSecret, 'utf8')
      .digest();
    timingSafeEqual(presentedHash, presentedHash);
  }
}
