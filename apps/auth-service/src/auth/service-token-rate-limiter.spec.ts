import { HttpException, HttpStatus } from '@nestjs/common';

import type { AuthSettings } from './auth-settings.js';
import { readTrustedClientIp } from './client-ip.js';
import { ServiceTokenRateLimiter } from './service-token-rate-limiter.js';

describe('ServiceTokenRateLimiter', () => {
  const settings = {
    otpHashPepper: 'unit-test-otp-pepper-32chars-min!!',
    s2sTokenMaxRequestsPerIp: 2,
    s2sTokenRequestWindowSeconds: 900,
  } as AuthSettings;

  let limiter: ServiceTokenRateLimiter;

  beforeEach(() => {
    limiter = new ServiceTokenRateLimiter(settings);
  });

  it('allows requests under the per-IP limit', () => {
    expect(() => limiter.assertAllowed('10.0.0.1')).not.toThrow();
    expect(() => limiter.assertAllowed('10.0.0.1')).not.toThrow();
  });

  it('rejects when the per-IP limit is exceeded', () => {
    limiter.assertAllowed('10.0.0.2');
    limiter.assertAllowed('10.0.0.2');
    try {
      limiter.assertAllowed('10.0.0.2');
      throw new Error('expected rate limit');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  });

  it('keys buckets by trusted IP and is not affected by spoofed X-Forwarded-For', () => {
    const spoofed = {
      ip: '10.0.0.8',
      headers: { 'x-forwarded-for': '198.51.100.1' },
      socket: { remoteAddress: '10.0.0.8' },
    };

    const trusted = readTrustedClientIp(spoofed);
    expect(trusted).toBe('10.0.0.8');

    limiter.assertAllowed(trusted);
    limiter.assertAllowed(trusted);
    expect(() => limiter.assertAllowed(trusted)).toThrow(HttpException);

    // A different trusted IP still has budget; spoofed header is irrelevant.
    expect(() =>
      limiter.assertAllowed(
        readTrustedClientIp({
          ip: '10.0.0.9',
          headers: { 'x-forwarded-for': '198.51.100.1' },
        }),
      ),
    ).not.toThrow();
  });
});
