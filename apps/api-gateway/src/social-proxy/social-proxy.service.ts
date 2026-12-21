import type { IncomingHttpHeaders } from 'node:http';

import {
  BadGatewayException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';

import { SocialProxySettings } from './social-proxy.settings.js';

/** The upstream paths this proxy can ever call. */
export type SocialServicePath =
  | '/social/follow/me'
  | '/social/follow/me/counts'
  | '/social/feed'
  | '/social/feed/friends'
  | '/social/discovery/profiles'
  | '/social/friend-requests'
  | '/social/friend-requests/incoming'
  | '/social/friend-requests/outgoing'
  | '/social/friends'
  | '/social/blocks'
  | `/social/follow/${string}`
  | `/social/followers/${string}`
  | `/social/following/${string}`
  | `/social/users/${string}/activities`
  | `/social/friend-requests/${string}/accept`
  | `/social/friend-requests/${string}/reject`
  | `/social/friend-requests/${string}`
  | `/social/friends/${string}`
  | `/social/blocks/${string}`
  | `/social/activities/${string}`
  | `/social/activities/${string}/like`
  | `/social/activities/${string}/comments`
  | `/social/activities/${string}/comments/${string}`;

export type SocialUpstreamMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface SocialUpstreamRequest {
  method: SocialUpstreamMethod;
  /** Fixed social-service path chosen by the route. Never client-supplied. */
  path: SocialServicePath;
  /** Raw query string as sent by the client, without the leading `?`. */
  query: string;
  headers: IncomingHttpHeaders;
  body?: Buffer;
}

export interface SocialUpstreamResponse {
  status: number;
  headers: Record<string, string | string[]>;
  body: Buffer;
}

/**
 * Only these client headers are passed on. Cookie is omitted (auth refresh
 * cookies belong to the auth-service). Identity headers are never forwarded.
 */
const FORWARDED_REQUEST_HEADERS = [
  'authorization',
  'content-type',
  'accept',
  'accept-language',
  'user-agent',
] as const;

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

/** Sends requests to the social-service. */
@Injectable()
export class SocialProxyService {
  private readonly logger = new Logger(SocialProxyService.name);

  constructor(
    @Inject(SocialProxySettings)
    private readonly settings: SocialProxySettings,
  ) {}

  async forward(
    request: SocialUpstreamRequest,
  ): Promise<SocialUpstreamResponse> {
    const query = request.query === '' ? '' : `?${request.query}`;
    const url = `${this.settings.baseUrl}${request.path}${query}`;
    const requestBody =
      request.method !== 'GET' &&
      request.method !== 'DELETE' &&
      request.body !== undefined &&
      request.body.length > 0
        ? new Uint8Array(request.body)
        : undefined;

    try {
      const response = await fetch(url, {
        method: request.method,
        headers: this.requestHeaders(request.headers),
        body: requestBody,
        redirect: 'manual',
        signal: AbortSignal.timeout(this.settings.timeoutMs),
      });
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
    request: SocialUpstreamRequest,
  ): BadGatewayException | GatewayTimeoutException {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
    this.logger.error(
      `${request.method} ${request.path} upstream ${
        isTimeout ? 'timed out' : 'failed'
      }${typeof cause?.code === 'string' ? ` (${cause.code})` : ''}`,
    );

    return isTimeout
      ? new GatewayTimeoutException('Social service timed out')
      : new BadGatewayException('Social service is unavailable');
  }
}