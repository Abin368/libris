import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';

import {
  ServiceAuthConfigurationError,
  ServiceAuthTransientError,
  ServiceAuthUnauthorizedRetryError,
} from './service-auth.errors.js';
import { ServiceAuthClient } from './service-auth.client.js';
import { ServiceTokenSettings } from './service-token.settings.js';

const adminDirectorySchema = z.array(
  z.strictObject({
    id: z.string().uuid(),
    email: z.string().email(),
  }),
);

export type AdminDirectoryEntry = z.infer<typeof adminDirectorySchema>[number];

/**
 * Fetches the current ADMIN directory from Auth Service using a service JWT.
 * Used by cover-report notification fan-out (`CoverIssueReported.v1`).
 */
@Injectable()
export class AdminDirectoryClient {
  private readonly logger = new Logger(AdminDirectoryClient.name);

  constructor(
    @Inject(ServiceTokenSettings)
    private readonly settings: ServiceTokenSettings,
    @Inject(ServiceAuthClient)
    private readonly serviceAuth: ServiceAuthClient,
  ) {}

  async listAdmins(): Promise<AdminDirectoryEntry[]> {
    if (!this.settings.enabled) {
      throw new ServiceAuthConfigurationError(
        'Service authentication is not configured',
      );
    }

    try {
      return await this.fetchAdmins(false);
    } catch (error) {
      if (error instanceof ServiceAuthUnauthorizedRetryError) {
        this.serviceAuth.invalidate();
        return this.fetchAdmins(true);
      }
      throw error;
    }
  }

  private async fetchAdmins(isRetry: boolean): Promise<AdminDirectoryEntry[]> {
    const token = await this.serviceAuth.getAccessToken();
    const url = `${this.settings.authServiceUrl}/internal/admins`;
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.settings.authServiceTimeoutMs,
    );

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });

      if (response.status === 401) {
        if (!isRetry) {
          throw new ServiceAuthUnauthorizedRetryError();
        }
        throw new ServiceAuthConfigurationError(
          'Auth Service rejected the service token after refresh',
        );
      }
      if (response.status === 403) {
        throw new ServiceAuthConfigurationError(
          'Service token lacks permission to read the admin directory',
        );
      }
      if (response.status >= 500 || response.status === 429) {
        throw new ServiceAuthTransientError(
          'Auth Service admin directory is temporarily unavailable',
        );
      }
      if (!response.ok) {
        throw new ServiceAuthConfigurationError(
          'Auth Service admin directory returned an unexpected status',
        );
      }

      const body: unknown = await response.json();
      const parsed = adminDirectorySchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceAuthConfigurationError(
          'Auth Service admin directory response was invalid',
        );
      }
      return parsed.data;
    } catch (error) {
      if (
        error instanceof ServiceAuthConfigurationError ||
        error instanceof ServiceAuthTransientError ||
        error instanceof ServiceAuthUnauthorizedRetryError
      ) {
        throw error;
      }
      this.logger.warn('Auth Service admin directory request failed');
      throw new ServiceAuthTransientError(
        'Unable to reach Auth Service admin directory',
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
