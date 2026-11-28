import { Inject, Injectable } from '@nestjs/common';

import { AuthSettings } from './auth-settings.js';

/**
 * The subset of Fastify's request/reply that `@fastify/cookie` adds. Declared
 * here so this class stays unit-testable and independent of Fastify's types.
 */
export interface CookieRequest {
  cookies?: Record<string, string | undefined>;
}

export interface CookieReply {
  setCookie(
    name: string,
    value: string,
    options: Record<string, unknown>,
  ): unknown;
  clearCookie(name: string, options: Record<string, unknown>): unknown;
}

/** The only place that knows how the refresh-token cookie is shaped. */
@Injectable()
export class RefreshCookieService {
  constructor(@Inject(AuthSettings) private readonly settings: AuthSettings) {}

  read(request: CookieRequest): string | undefined {
    return request.cookies?.[this.settings.refreshCookieName];
  }

  set(reply: CookieReply, token: string, expiresAt: Date): void {
    reply.setCookie(this.settings.refreshCookieName, token, {
      ...this.settings.refreshCookieOptions,
      expires: expiresAt,
      maxAge: this.settings.refreshTokenTtlSeconds,
    });
  }

  /** Clears with the same attributes it was set with, or browsers keep it. */
  clear(reply: CookieReply): void {
    reply.clearCookie(this.settings.refreshCookieName, {
      ...this.settings.refreshCookieOptions,
    });
  }
}
