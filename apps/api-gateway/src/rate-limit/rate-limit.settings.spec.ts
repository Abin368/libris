import type { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';
import { RateLimitSettings } from './rate-limit.settings.js';

describe('RateLimitSettings', () => {
  const settingsFor = (overrides: Record<string, unknown> = {}) => {
    const values: Record<string, unknown> = {
      AUTH_RATE_LIMIT_LOGIN_LIMIT: 10,
      AUTH_RATE_LIMIT_LOGIN_WINDOW_MS: 900_000,
      AUTH_RATE_LIMIT_REGISTER_LIMIT: 5,
      AUTH_RATE_LIMIT_REGISTER_WINDOW_MS: 3_600_000,
      AUTH_RATE_LIMIT_REFRESH_LIMIT: 60,
      AUTH_RATE_LIMIT_REFRESH_WINDOW_MS: 900_000,
      AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_LIMIT: 5,
      AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_WINDOW_MS: 3_600_000,
      AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_LIMIT: 20,
      AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_WINDOW_MS: 900_000,
      AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_LIMIT: 10,
      AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_WINDOW_MS: 900_000,
      AUTH_RATE_LIMIT_OAUTH_START_LIMIT: 10,
      AUTH_RATE_LIMIT_OAUTH_START_WINDOW_MS: 900_000,
      AUTH_RATE_LIMIT_ADMIN_CREATE_LIMIT: 10,
      AUTH_RATE_LIMIT_ADMIN_CREATE_WINDOW_MS: 900_000,
      USER_RATE_LIMIT_PROFILE_LOOKUP_LIMIT: 60,
      USER_RATE_LIMIT_PROFILE_LOOKUP_WINDOW_MS: 60_000,
      SOCIAL_RATE_LIMIT_DISCOVERY_LIMIT: 60,
      SOCIAL_RATE_LIMIT_DISCOVERY_WINDOW_MS: 60_000,
      SOCIAL_RATE_LIMIT_FRIEND_REQUEST_LIMIT: 30,
      SOCIAL_RATE_LIMIT_FRIEND_REQUEST_WINDOW_MS: 60_000,
      SOCIAL_RATE_LIMIT_ENGAGEMENT_LIMIT: 120,
      SOCIAL_RATE_LIMIT_ENGAGEMENT_WINDOW_MS: 60_000,
      SOCIAL_RATE_LIMIT_ACTIVITY_READ_LIMIT: 120,
      SOCIAL_RATE_LIMIT_ACTIVITY_READ_WINDOW_MS: 60_000,
      AUTH_RATE_LIMIT_STORE_FAILURE_MODE: 'closed',
      TRUSTED_PROXIES: '',
      ...overrides,
    };
    const config = {
      get: (key: string) => values[key],
    } as unknown as ConfigService<EnvironmentVariables, true>;
    return new RateLimitSettings(config);
  };

  it('reads a separate policy for each endpoint', () => {
    const { policies } = settingsFor();

    expect(policies.login).toEqual({ limit: 10, windowMs: 900_000 });
    expect(policies.register).toEqual({ limit: 5, windowMs: 3_600_000 });
    expect(policies.refresh).toEqual({ limit: 60, windowMs: 900_000 });
    expect(policies.passwordResetRequest).toEqual({
      limit: 5,
      windowMs: 3_600_000,
    });
    expect(policies.passwordResetVerify).toEqual({
      limit: 20,
      windowMs: 900_000,
    });
    expect(policies.passwordResetComplete).toEqual({
      limit: 10,
      windowMs: 900_000,
    });
    expect(policies.oauthStart).toEqual({
      limit: 10,
      windowMs: 900_000,
    });
    expect(policies.adminCreate).toEqual({
      limit: 10,
      windowMs: 900_000,
    });
    expect(policies.userProfileLookup).toEqual({
      limit: 60,
      windowMs: 60_000,
    });
    expect(policies.socialDiscovery).toEqual({
      limit: 60,
      windowMs: 60_000,
    });
    expect(policies.socialFriendRequest).toEqual({
      limit: 30,
      windowMs: 60_000,
    });
    expect(policies.socialEngagement).toEqual({
      limit: 120,
      windowMs: 60_000,
    });
    expect(policies.socialActivityRead).toEqual({
      limit: 120,
      windowMs: 60_000,
    });
  });

  it('has no policy for logout', () => {
    expect(Object.keys(settingsFor().policies)).not.toContain('logout');
  });

  it('reads the failure mode and splits the trusted proxies', () => {
    const settings = settingsFor({
      AUTH_RATE_LIMIT_STORE_FAILURE_MODE: 'open',
      TRUSTED_PROXIES: '10.0.0.5, 172.16.0.0/12',
    });

    expect(settings.storeFailureMode).toBe('open');
    expect(settings.trustedProxies).toEqual(['10.0.0.5', '172.16.0.0/12']);
  });

  it('trusts no proxy by default', () => {
    expect(settingsFor().trustedProxies).toEqual([]);
  });
});
