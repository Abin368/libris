import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

interface WindowBucket {
  count: number;
  windowStartedAtMs: number;
}

/** Max admin-create attempts per creator within one window. */
const ADMIN_CREATE_LIMIT = 10;
/** Sliding window length for admin-create throttling. */
const ADMIN_CREATE_WINDOW_MS = 15 * 60 * 1000;

/**
 * Defence-in-depth throttle for administrator creation, keyed by the verified
 * creator user id (not client IP). Gateway rate limiting remains the public edge.
 */
@Injectable()
export class AdminCreateRateLimiter {
  private readonly buckets = new Map<string, WindowBucket>();

  assertAllowed(creatorUserId: string): void {
    const now = Date.now();
    let bucket = this.buckets.get(creatorUserId);
    if (
      bucket === undefined ||
      now - bucket.windowStartedAtMs >= ADMIN_CREATE_WINDOW_MS
    ) {
      bucket = { count: 0, windowStartedAtMs: now };
      this.buckets.set(creatorUserId, bucket);
    }

    if (bucket.count >= ADMIN_CREATE_LIMIT) {
      throw new HttpException(
        'Too many administrator creation attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    bucket.count += 1;
  }

  /** Test helper: drop in-memory counters. */
  reset(): void {
    this.buckets.clear();
  }
}
