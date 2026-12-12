import type { IncomingHttpHeaders } from 'node:http';

import {
  BadGatewayException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';

import { UserProxySettings } from './user-proxy.settings.js';

/** The upstream paths this proxy can ever call. */
export type UserServicePath =
  | '/profiles/me'
  | '/profiles/batch'
  | `/profiles/by-libris-id/${string}`
  | `/profiles/${string}`;

export interface UserUpstreamRequest {
  method: 'GET' | 'PATCH' | 'POST';
  /** Fixed user-service path chosen by the route. Never client-supplied. */
  path: UserServicePath;
  headers: IncomingHttpHeaders;
  body?: Buffer;
}

export interface UserUpstreamResponse {
  status: number;
  headers: Record<string, string | string[]>;
  body: Buffer;
}

/**
 * Only these client headers are passed on. In particular `cookie` (the
 * refresh-token cookie belongs to the auth-service only) and any
 * `x-user-id`-style identity header are dropped: the user-service derives
 * identity from the access token itself, and the gateway adds no identity.
 */
const FORWARDED_REQUEST_HEADERS = [
  'authorization',
  'content-type',
  'accept',
  'accept-language',
  'user-agent',
] as const;

/**
 * Not copied from the upstream response: hop-by-hop headers (RFC 9110 7.6.1),
 * and the framing headers of a body that `fetch` has already decoded, which
 * Fastify recomputes for the body it actually sends.
 */
const OMITTED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'content-encoding',
]);

/** Sends requests to the user-service. It knows HTTP, not profiles or JWTs. */
@Injectable()
export class UserProxyService {
  private readonly logger = new Logger(UserProxyService.name);

  constructor(
    @Inject(UserProxySettings) private readonly settings: UserProxySettings,
  ) {}

  /**
   * Resolves with whatever the user-service answered, including 4xx and 5xx.
   * Rejects with a 504 on timeout and a 502 when it cannot be reached; the
   * messages are generic so no upstream detail reaches the client.
   *
   * No query string is forwarded: the profile endpoints take none.
   */
  async forward(request: UserUpstreamRequest): Promise<UserUpstreamResponse> {
    const url = `${this.settings.baseUrl}${request.path}`;
    const requestBody =
      request.method !== 'GET' &&
      request.body !== undefined &&
      request.body.length > 0
        ? new Uint8Array(request.body)
        : undefined;

    try {
      const response = await fetch(url, {
        method: request.method,
        headers: this.requestHeaders(request.headers),
        body: requestBody,
        // A redirect is the user-service's answer; never follow it to a host
        // the gateway was not configured for.
        redirect: 'manual',
        signal: AbortSignal.timeout(this.settings.timeoutMs),
      });
      // Read inside the try: the timeout also covers a stalled response body.
      const body = Buffer.from(await response.arrayBuffer());

      return {
        status: response.status,
        headers: this.responseHeaders(response.headers),
        body,
      };
    } catch (error) {
      throw this.toGatewayError(error, request);
    }
  }

  private requestHeaders(incoming: IncomingHttpHeaders): Headers {
    const headers = new Headers();
    for (const name of FORWARDED_REQUEST_HEADERS) {
      const value = incoming[name];
      if (typeof value === 'string') {
        headers.set(name, value);
      }
    }
    return headers;
  }

  private responseHeaders(
    upstream: Headers,
  ): Record<string, string | string[]> {
    const headers: Record<string, string | string[]> = {};
    for (const [name, value] of upstream) {
      // Set-Cookie must not be joined into one value; handled below.
      if (name !== 'set-cookie' && !OMITTED_RESPONSE_HEADERS.has(name)) {
        headers[name] = value;
      }
    }
    const cookies = upstream.getSetCookie();
    if (cookies.length > 0) {
      headers['set-cookie'] = cookies;
    }
    return headers;
  }

  private toGatewayError(
    error: unknown,
    request: UserUpstreamRequest,
  ): BadGatewayException | GatewayTimeoutException {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    // Log only the failure class, never headers, tokens or bodies (profile data).
    const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
    this.logger.error(
      `${request.method} ${request.path} upstream ${
        isTimeout ? 'timed out' : 'failed'
      }${typeof cause?.code === 'string' ? ` (${cause.code})` : ''}`,
    );

    return isTimeout
      ? new GatewayTimeoutException('User service timed out')
      : new BadGatewayException('User service is unavailable');
  }
}
