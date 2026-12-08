import { createHash } from 'node:crypto';

import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';

import { AuthSettings } from './auth-settings.js';

interface WindowBucket {
  count: number;
  windowStartedAtMs: number;
}

/**
 * Defence-in-depth throttle for `POST /internal/oauth/token`, keyed by a hash
 * of the caller IP. Never logs IPs or credentials.
 *
 * Trusted-proxy assumption: callers must pass the framework request IP from
 * `readTrustedClientIp` (never a raw `X-Forwarded-For` value). Enable Fastify
 * `trustProxy` only when Auth Service sits behind a trusted reverse proxy that
 * strips/overwrites untrusted forwarded headers.
 *
 * Single-process limitation: counters live in an in-memory `Map`. Limits apply
 * per Auth Service process. Use a distributed limiter (shared store) when
 * multiple Auth Service instances share a public or semi-public path to
 * `/internal/oauth/token`, or when process restarts must not reset budgets.
 */
@Injectable()
export class ServiceTokenRateLimiter {
  private readonly buckets = new Map<string, WindowBucket>();

  constructor(@Inject(AuthSettings) private readonly settings: AuthSettings) {}

  assertAllowed(clientIp: string | undefined): void {
    const key = this.bucketKey(clientIp);
    const now = Date.now();
    const windowMs = this.settings.s2sTokenRequestWindowSeconds * 1000;
    const limit = this.settings.s2sTokenMaxRequestsPerIp;

    let bucket = this.buckets.get(key);
    if (bucket === undefined || now - bucket.windowStartedAtMs >= windowMs) {
      bucket = { count: 0, windowStartedAtMs: now };
      this.buckets.set(key, bucket);
    }

    if (bucket.count >= limit) {
      throw new HttpException(
        'Too many token requests. Please try again later.',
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
      .update(`${this.settings.otpHashPepper}:s2s-token:${clientIp}`)
      .digest('hex');
  }
}
