import {
  type ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  normalizeIp,
  type ThrottlerModuleOptions,
  type ThrottlerRequest,
  ThrottlerGuard,
  type ThrottlerStorage,
} from '@nestjs/throttler';

import { getAuthRateLimitRoute } from './auth-rate-limit.decorator.js';
import {
  type ClientIpRequest,
  ClientIpResolver,
} from './client-ip.resolver.js';
import { RateLimitSettings } from './rate-limit.settings.js';

/** Hint sent with the 503 when the limiter fails closed. */
export const STORE_FAILURE_RETRY_AFTER_SECONDS = 5;

/**
 * Rate limits requests per client IP. It is HTTP plumbing only: it never
 * reads a body, a token or a cookie, and knows nothing about authentication.
 *
 * - 429 with `Retry-After` comes from the throttler when a limit is exceeded.
 * - A failure of the storage itself (not a limit) is handled here according
 *   to `AUTH_RATE_LIMIT_STORE_FAILURE_MODE`.
 */
@Injectable()
export class AuthRateLimitGuard extends ThrottlerGuard {
  private readonly failureLogger = new Logger(AuthRateLimitGuard.name);

  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    @Inject(Reflector) reflector: Reflector,
    @Inject(ClientIpResolver) private readonly clientIp: ClientIpResolver,
    @Inject(RateLimitSettings) private readonly settings: RateLimitSettings,
  ) {
    super(options, storageService, reflector);
  }

  protected override async getTracker(
    req: Record<string, unknown>,
  ): Promise<string> {
    const address = this.clientIp.resolve(req as unknown as ClientIpRequest);
    // Groups an IPv6 client's /64 so rotating addresses inside it is no bypass.
    return address === 'unknown' ? address : normalizeIp(address);
  }

  protected override async handleRequest(
    requestProps: ThrottlerRequest,
  ): Promise<boolean> {
    try {
      return await super.handleRequest(requestProps);
    } catch (error) {
      // 429 and any other deliberate HTTP answer pass through untouched.
      if (error instanceof HttpException) {
        throw error;
      }
      return this.onStoreFailure(requestProps.context, error);
    }
  }

  private onStoreFailure(context: ExecutionContext, error: unknown): boolean {
    const mode = this.settings.storeFailureMode;
    const route = getAuthRateLimitRoute(context) ?? 'unknown';
    // Only the error class: store errors can carry connection details.
    const errorName = error instanceof Error ? error.name : typeof error;
    this.failureLogger.error(
      `Rate-limit store failed on ${route} (${errorName}); failing ${mode}`,
    );

    if (mode === 'open') {
      return true;
    }
    const { res } = this.getRequestResponse(context);
    this.setResponseHeader(
      res,
      'Retry-After',
      STORE_FAILURE_RETRY_AFTER_SECONDS,
    );
    throw new ServiceUnavailableException('Rate limiting is unavailable');
  }
}
