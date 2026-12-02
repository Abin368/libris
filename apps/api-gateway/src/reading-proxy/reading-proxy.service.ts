import type { IncomingHttpHeaders } from 'node:http';

import {
  BadGatewayException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';

import { ReadingProxySettings } from './reading-proxy.settings.js';

/** The upstream paths this proxy can ever call. */
export type ReadingServicePath =
  | '/library'
  | '/library/counts'
  | `/library/${string}`
  | `/library/${string}/status`
  | `/library/${string}/progress`;

export interface ReadingUpstreamRequest {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** Fixed reading-service path chosen by the route. Never client-supplied. */
  path: ReadingServicePath;
  /** Raw query string as sent by the client, without the leading `?`. */
  query: string;
  headers: IncomingHttpHeaders;
  body?: Buffer;
}

export interface ReadingUpstreamResponse {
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

/** Sends requests to the reading-service. */
@Injectable()
export class ReadingProxyService {
  private readonly logger = new Logger(ReadingProxyService.name);

  constructor(
    @Inject(ReadingProxySettings)
    private readonly settings: ReadingProxySettings,
  ) {}

  async forward(
    request: ReadingUpstreamRequest,
  ): Promise<ReadingUpstreamResponse> {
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
    request: ReadingUpstreamRequest,
  ): BadGatewayException | GatewayTimeoutException {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
    this.logger.error(
      `${request.method} ${request.path} upstream ${
        isTimeout ? 'timed out' : 'failed'
      }${typeof cause?.code === 'string' ? ` (${cause.code})` : ''}`,
    );

    return isTimeout
      ? new GatewayTimeoutException('Reading service timed out')
      : new BadGatewayException('Reading service is unavailable');
  }
}
