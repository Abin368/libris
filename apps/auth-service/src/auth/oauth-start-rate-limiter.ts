import { createHash } from 'node:crypto';

import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';

import { AuthSettings } from './auth-settings.js';

interface WindowBucket {
  count: number;
  windowStartedAtMs: number;
}

/**
 * Defence-in-depth IP throttle for Google OAuth start when auth-service is
 * reached directly (gateway remains the primary public limiter).
 */
@Injectable()
export class OAuthStartRateLimiter {
  private readonly buckets = new Map<string, WindowBucket>();

  constructor(@Inject(AuthSettings) private readonly settings: AuthSettings) {}

  assertAllowed(clientIp: string | undefined): void {
    const key = this.bucketKey(clientIp);
    const now = Date.now();
    const windowMs = this.settings.oauthStartRequestWindowSeconds * 1000;
    const limit = this.settings.oauthStartMaxRequestsPerIp;

    let bucket = this.buckets.get(key);
    if (bucket === undefined || now - bucket.windowStartedAtMs >= windowMs) {
      bucket = { count: 0, windowStartedAtMs: now };
      this.buckets.set(key, bucket);
    }

    if (bucket.count >= limit) {
      throw new HttpException(
        'Too many Google sign-in attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    bucket.count += 1;
  }

  /** Test helper: drop in-memory counters. */
  reset(): void {
    this.buckets.clear();
  }

  private bucketKey(clientIp: string | undefined): string {
    if (!clientIp || clientIp.length === 0) {
      return 'unknown';
    }
    return createHash('sha256')
      .update(`${this.settings.otpHashPepper}:oauth-start:${clientIp}`)
      .digest('hex');
  }
}
