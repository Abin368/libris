import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  ServiceAuthConfigurationError,
  ServiceAuthTransientError,
} from './service-auth.errors.js';
import { ServiceTokenSettings } from './service-token.settings.js';

interface CachedToken {
  token: string;
  /** Epoch ms when the cached token should be refreshed. */
  refreshAtMs: number;
  /** Absolute expiry epoch ms from Auth Service. */
  expiresAtMs: number;
}

interface TokenEndpointResponse {
  access_token?: unknown;
  token_type?: unknown;
  expires_in?: unknown;
}

/** Refresh 45 seconds before expiry (within the 30–60s guidance). */
const REFRESH_SKEW_MS = 45_000;

/**
 * Obtains and caches Auth Service client-credentials tokens.
 * Never logs credentials, tokens, or Authorization headers.
 */
@Injectable()
export class ServiceAuthClient {
  private readonly logger = new Logger(ServiceAuthClient.name);
  private cached: CachedToken | null = null;
  private inFlight: Promise<string> | null = null;

  constructor(
    @Inject(ServiceTokenSettings)
    private readonly settings: ServiceTokenSettings,
  ) {}

  /** Returns a usable Bearer token, refreshing when near expiry. */
  async getAccessToken(): Promise<string> {
    this.assertConfigured();

    const now = Date.now();
    if (this.cached !== null && now < this.cached.refreshAtMs) {
      return this.cached.token;
    }

    if (this.inFlight !== null) {
      return this.inFlight;
    }

    this.inFlight = this.fetchAndCache().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /** Drops the cache so the next call fetches a fresh token. */
  invalidate(): void {
    this.cached = null;
  }

  /** Test helper. */
  getCachedTokenForTests(): string | null {
    return this.cached?.token ?? null;
  }

  private assertConfigured(): void {
    if (!this.settings.enabled) {
      throw new ServiceAuthConfigurationError(
        'Service authentication is not configured',
      );
    }
  }

  private async fetchAndCache(): Promise<string> {
    const url = `${this.settings.authServiceUrl}/internal/oauth/token`;
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.settings.authServiceTimeoutMs,
    );

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          grant_type: 'client_credentials',
          client_id: this.settings.clientId,
          client_secret: this.settings.clientSecret,
        }),
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        throw new ServiceAuthConfigurationError(
          'Service client credentials were rejected by Auth Service',
        );
      }
      if (response.status >= 500 || response.status === 429) {
        throw new ServiceAuthTransientError(
          'Auth Service token endpoint is temporarily unavailable',
        );
      }
      if (!response.ok) {
        throw new ServiceAuthConfigurationError(
          'Auth Service token endpoint returned an unexpected status',
        );
      }

      const body = (await response.json()) as TokenEndpointResponse;
      if (
        typeof body.access_token !== 'string' ||
        body.access_token.length === 0 ||
        body.token_type !== 'Bearer' ||
        typeof body.expires_in !== 'number' ||
        !Number.isFinite(body.expires_in) ||
        body.expires_in <= 0
      ) {
        throw new ServiceAuthConfigurationError(
          'Auth Service token response was invalid',
        );
      }

      const now = Date.now();
      const expiresAtMs = now + body.expires_in * 1000;
      const refreshAtMs = Math.max(
        now,
        expiresAtMs - REFRESH_SKEW_MS,
      );
      this.cached = {
        token: body.access_token,
        refreshAtMs,
        expiresAtMs,
      };
      return body.access_token;
    } catch (error) {
      if (
        error instanceof ServiceAuthConfigurationError ||
        error instanceof ServiceAuthTransientError
      ) {
        throw error;
      }
      this.logger.warn('Auth Service token request failed');
      throw new ServiceAuthTransientError(
        'Unable to reach Auth Service token endpoint',
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
