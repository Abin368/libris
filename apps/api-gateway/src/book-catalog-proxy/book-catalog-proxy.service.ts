import type { IncomingHttpHeaders } from 'node:http';

import {
  BadGatewayException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';

import { BookCatalogProxySettings } from './book-catalog-proxy.settings.js';

/** The upstream paths this proxy can ever call. */
export type BookCatalogServicePath =
  | '/books/guest/search'
  | '/books/guest/discovery'
  | '/books/search'
  | '/books/discovery'
  | '/books/cover-reports'
  | '/books/cover-reports/me'
  | '/books/admin/cover-reports'
  | `/books/admin/cover-reports/${string}/review`
  | `/books/admin/books/${string}/cover-override`
  | `/books/${string}`
  | `/books/provider/google-books/${string}`
  | `/books/import/google-books/${string}`;

export interface BookCatalogUpstreamRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  /** Fixed book-catalog path chosen by the route. Never a free-form client path. */
  path: BookCatalogServicePath;
  /** Raw query string as sent by the client, without the leading `?`. */
  query: string;
  headers: IncomingHttpHeaders;
  body?: Buffer;
}

export interface BookCatalogUpstreamResponse {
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

/**
 * Not copied from the upstream response: hop-by-hop headers (RFC 9110 7.6.1),
 * and framing headers of a body that `fetch` has already decoded.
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

/** Sends requests to the book-catalog-service. */
@Injectable()
export class BookCatalogProxyService {
  private readonly logger = new Logger(BookCatalogProxyService.name);

  constructor(
    @Inject(BookCatalogProxySettings)
    private readonly settings: BookCatalogProxySettings,
  ) {}

  /**
   * Resolves with whatever the book-catalog-service answered, including 4xx
   * and 5xx. Rejects with 504 on timeout and 502 when unreachable.
   */
  async forward(
    request: BookCatalogUpstreamRequest,
  ): Promise<BookCatalogUpstreamResponse> {
    const query = request.query === '' ? '' : `?${request.query}`;
    const url = `${this.settings.baseUrl}${request.path}${query}`;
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
    request: BookCatalogUpstreamRequest,
  ): BadGatewayException | GatewayTimeoutException {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
    this.logger.error(
      `${request.method} ${request.path} upstream ${
        isTimeout ? 'timed out' : 'failed'
      }${typeof cause?.code === 'string' ? ` (${cause.code})` : ''}`,
    );

    return isTimeout
      ? new GatewayTimeoutException('Book catalog service timed out')
      : new BadGatewayException('Book catalog service is unavailable');
  }
}
