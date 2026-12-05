import { HttpException } from '@nestjs/common';

import type { AuthSettings } from './auth-settings.js';
import { OAuthStartRateLimiter } from './oauth-start-rate-limiter.js';

describe('OAuthStartRateLimiter', () => {
  const settings = {
    otpHashPepper: 'unit-test-otp-pepper-32chars-min!!',
    oauthStartMaxRequestsPerIp: 2,
    oauthStartRequestWindowSeconds: 900,
  } as AuthSettings;

  let limiter: OAuthStartRateLimiter;

  beforeEach(() => {
    limiter = new OAuthStartRateLimiter(settings);
  });

  it('allows requests under the per-IP limit', () => {
    expect(() => limiter.assertAllowed('127.0.0.1')).not.toThrow();
    expect(() => limiter.assertAllowed('127.0.0.1')).not.toThrow();
  });

  it('rejects further requests from the same IP once the limit is hit', () => {
    limiter.assertAllowed('10.0.0.1');
    limiter.assertAllowed('10.0.0.1');
    expect(() => limiter.assertAllowed('10.0.0.1')).toThrow(HttpException);
  });

  it('tracks IPs independently so legitimate users are not blocked by others', () => {
    limiter.assertAllowed('10.0.0.1');
    limiter.assertAllowed('10.0.0.1');
    expect(() => limiter.assertAllowed('10.0.0.1')).toThrow(HttpException);
    expect(() => limiter.assertAllowed('10.0.0.2')).not.toThrow();
  });
});
