import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';
import type { AuthRateLimitRoute } from './auth-rate-limit.decorator.js';
import { parseTrustedProxies } from './trusted-proxies.js';

export interface RateLimitPolicy {
  /** Requests allowed per client IP within one window. */
  limit: number;
  windowMs: number;
}

export type StoreFailureMode = 'open' | 'closed';

/**
 * Typed, read-once view of the rate-limiting configuration, so no other class
 * touches raw configuration keys.
 */
@Injectable()
export class RateLimitSettings {
  readonly policies: Readonly<Record<AuthRateLimitRoute, RateLimitPolicy>>;
  readonly storeFailureMode: StoreFailureMode;
  /** Proxy IPs/CIDRs whose `X-Forwarded-For` is believed. Empty trusts none. */
  readonly trustedProxies: readonly string[];

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.policies = {
      login: {
        limit: config.get('AUTH_RATE_LIMIT_LOGIN_LIMIT', { infer: true }),
        windowMs: config.get('AUTH_RATE_LIMIT_LOGIN_WINDOW_MS', {
          infer: true,
        }),
      },
      register: {
        limit: config.get('AUTH_RATE_LIMIT_REGISTER_LIMIT', { infer: true }),
        windowMs: config.get('AUTH_RATE_LIMIT_REGISTER_WINDOW_MS', {
          infer: true,
        }),
      },
      refresh: {
        limit: config.get('AUTH_RATE_LIMIT_REFRESH_LIMIT', { infer: true }),
        windowMs: config.get('AUTH_RATE_LIMIT_REFRESH_WINDOW_MS', {
          infer: true,
        }),
      },
      passwordResetRequest: {
        limit: config.get('AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_LIMIT', {
          infer: true,
        }),
        windowMs: config.get(
          'AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_WINDOW_MS',
          { infer: true },
        ),
      },
      passwordResetVerify: {
        limit: config.get('AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_LIMIT', {
          infer: true,
        }),
        windowMs: config.get(
          'AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_WINDOW_MS',
          { infer: true },
        ),
      },
      passwordResetComplete: {
        limit: config.get('AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_LIMIT', {
          infer: true,
        }),
        windowMs: config.get(
          'AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_WINDOW_MS',
          { infer: true },
        ),
      },
      oauthStart: {
        limit: config.get('AUTH_RATE_LIMIT_OAUTH_START_LIMIT', { infer: true }),
        windowMs: config.get('AUTH_RATE_LIMIT_OAUTH_START_WINDOW_MS', {
          infer: true,
        }),
      },
      adminCreate: {
        limit: config.get('AUTH_RATE_LIMIT_ADMIN_CREATE_LIMIT', {
          infer: true,
        }),
        windowMs: config.get('AUTH_RATE_LIMIT_ADMIN_CREATE_WINDOW_MS', {
          infer: true,
        }),
      },
      userProfileLookup: {
        limit: config.get('USER_RATE_LIMIT_PROFILE_LOOKUP_LIMIT', {
          infer: true,
        }),
        windowMs: config.get('USER_RATE_LIMIT_PROFILE_LOOKUP_WINDOW_MS', {
          infer: true,
        }),
      },
      socialDiscovery: {
        limit: config.get('SOCIAL_RATE_LIMIT_DISCOVERY_LIMIT', {
          infer: true,
        }),
        windowMs: config.get('SOCIAL_RATE_LIMIT_DISCOVERY_WINDOW_MS', {
          infer: true,
        }),
      },
      socialFriendRequest: {
        limit: config.get('SOCIAL_RATE_LIMIT_FRIEND_REQUEST_LIMIT', {
          infer: true,
        }),
        windowMs: config.get('SOCIAL_RATE_LIMIT_FRIEND_REQUEST_WINDOW_MS', {
          infer: true,
        }),
      },
      socialEngagement: {
        limit: config.get('SOCIAL_RATE_LIMIT_ENGAGEMENT_LIMIT', {
          infer: true,
        }),
        windowMs: config.get('SOCIAL_RATE_LIMIT_ENGAGEMENT_WINDOW_MS', {
          infer: true,
        }),
      },
      socialActivityRead: {
        limit: config.get('SOCIAL_RATE_LIMIT_ACTIVITY_READ_LIMIT', {
          infer: true,
        }),
        windowMs: config.get('SOCIAL_RATE_LIMIT_ACTIVITY_READ_WINDOW_MS', {
          infer: true,
        }),
      },
    };
    this.storeFailureMode = config.get('AUTH_RATE_LIMIT_STORE_FAILURE_MODE', {
      infer: true,
    });
    this.trustedProxies = parseTrustedProxies(
      config.get('TRUSTED_PROXIES', { infer: true }),
    );
  }
}
