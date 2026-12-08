import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

/**
 * Typed S2S settings for talking to Auth Service over the internal network.
 * Notification obtains tokens via client credentials; Auth Service verifies
 * the resulting service JWT. This service does not load a service public key.
 */
@Injectable()
export class ServiceTokenSettings {
  readonly authServiceUrl: string;
  readonly authServiceTimeoutMs: number;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly enabled: boolean;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.authServiceUrl = config.get('AUTH_SERVICE_URL', { infer: true });
    this.authServiceTimeoutMs = config.get('AUTH_SERVICE_TIMEOUT_MS', {
      infer: true,
    });
    this.clientId = config.get('S2S_CLIENT_ID', { infer: true });
    this.clientSecret = config.get('S2S_CLIENT_SECRET', { infer: true });

    this.enabled =
      this.authServiceUrl.length > 0 &&
      this.clientId.length > 0 &&
      this.clientSecret.length > 0;
  }
}
