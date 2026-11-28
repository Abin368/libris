import type { IncomingHttpHeaders } from 'node:http';

import {
  BadGatewayException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';

import { AuthProxySettings } from './auth-proxy.settings.js';

export interface UpstreamRequest {
  method: string;
  /** Fixed auth-service path chosen by the route, e.g. `/auth/login`. */
  path: string;
  /** Raw query string as sent by the client, without the leading `?`. */
  query: string;
  headers: IncomingHttpHeaders;
  body?: Buffer;
}

export interface UpstreamResponse {
  status: number;
  headers: Record<string, string | string[]>;
  body: Buffer;
}

/**
 * Only these client headers are passed on. Everything else, notably any
 * `x-user-id`-style identity header, is dropped: the auth-service must derive
 * identity from the access token itself.
 */
const FORWARDED_REQUEST_HEADERS = [
  'authorization',
  'cookie',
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

/** Sends requests to the auth-service. It knows HTTP, not authentication. */
@Injectable()
export class AuthProxyService {
  private readonly logger = new Logger(AuthProxyService.name);

  constructor(
    @Inject(AuthProxySettings) private readonly settings: AuthProxySettings,
  ) {}

  /**
   * Resolves with whatever the auth-service answered, including 4xx and 5xx.
   * Rejects with a 504 on timeout and a 502 when it cannot be reached; the
   * messages are generic so no upstream detail reaches the client.
   */
  async forward(request: UpstreamRequest): Promise<UpstreamResponse> {
    const query = request.query === '' ? '' : `?${request.query}`;
    const url = `${this.settings.baseUrl}${request.path}${query}`;
    const canHaveBody = request.method !== 'GET' && request.method !== 'HEAD';
    const requestBody =
      canHaveBody && request.body !== undefined && request.body.length > 0
        ? new Uint8Array(request.body)
        : undefined;

    try {
      const response = await fetch(url, {
        method: request.method,
        headers: this.requestHeaders(request.headers),
        body: requestBody,
        // A redirect is the auth-service's answer; never follow it to a host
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
    request: UpstreamRequest,
  ): BadGatewayException | GatewayTimeoutException {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    // Log only the failure class, never headers, cookies or bodies.
    const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
    this.logger.error(
      `${request.method} ${request.path} upstream ${
        isTimeout ? 'timed out' : 'failed'
      }${typeof cause?.code === 'string' ? ` (${cause.code})` : ''}`,
    );

    return isTimeout
      ? new GatewayTimeoutException('Authentication service timed out')
      : new BadGatewayException('Authentication service is unavailable');
  }
}
