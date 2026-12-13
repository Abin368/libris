import { Inject, Injectable } from '@nestjs/common';
import type {
  ThrottlerModuleOptions,
  ThrottlerOptionsFactory,
} from '@nestjs/throttler';

import {
  type RateLimitRoute,
  getAuthRateLimitRoute,
} from './auth-rate-limit.decorator.js';
import { RateLimitSettings } from './rate-limit.settings.js';

export const RATE_LIMITED_MESSAGE =
  'Too many requests. Please try again later.';

/**
 * Turns `RateLimitSettings` into throttler options. One throttler serves all
 * endpoints: limit and window are resolved per request from the handler's
 * `@AuthRateLimit()` route, and handlers without one are skipped. The
 * throttler's storage key includes the handler name, so every endpoint keeps
 * its own counter.
 *
 * No `storage` is set, so the throttler's in-memory storage is used. A shared
 * store (e.g. Redis) plugs in here via `storage`.
 */
@Injectable()
export class AuthRateLimitOptions implements ThrottlerOptionsFactory {
  constructor(
    @Inject(RateLimitSettings) private readonly settings: RateLimitSettings,
  ) {}

  createThrottlerOptions(): ThrottlerModuleOptions {
    const policyOf = (route: RateLimitRoute | undefined) => {
      // Guest reads reuse the trusted-IP resolver and existing limiter storage.
      // Counters remain separate from authentication endpoints.
      if (route === 'guestCatalog') return { limit: 30, windowMs: 60_000 };
      if (route === undefined) {
        // Unreachable: `skipIf` filters these out first.
        throw new Error('Handler has no rate-limit policy');
      }
      return this.settings.policies[route];
    };

    return {
      errorMessage: RATE_LIMITED_MESSAGE,
      throttlers: [
        {
          skipIf: (context) => getAuthRateLimitRoute(context) === undefined,
          limit: (context) => policyOf(getAuthRateLimitRoute(context)).limit,
          ttl: (context) => policyOf(getAuthRateLimitRoute(context)).windowMs,
          // Once over the limit the client waits out a full window.
          blockDuration: (context) =>
            policyOf(getAuthRateLimitRoute(context)).windowMs,
        },
      ],
    };
  }
}
