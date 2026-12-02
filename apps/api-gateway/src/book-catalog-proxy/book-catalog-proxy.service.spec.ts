import {
  BadGatewayException,
  GatewayTimeoutException,
  Logger,
} from '@nestjs/common';

import {
  MockUpstream,
  unusedBaseUrl,
} from '../../test/support/mock-upstream.js';
import type { BookCatalogUpstreamRequest } from './book-catalog-proxy.service.js';
import { BookCatalogProxyService } from './book-catalog-proxy.service.js';
import type { BookCatalogProxySettings } from './book-catalog-proxy.settings.js';

describe('BookCatalogProxyService', () => {
  const upstream = new MockUpstream();

  const serviceFor = (baseUrl: string, timeoutMs = 2000) =>
    new BookCatalogProxyService({
      baseUrl,
      timeoutMs,
    } as BookCatalogProxySettings);

  const get = (
    overrides: Partial<BookCatalogUpstreamRequest> = {},
  ): BookCatalogUpstreamRequest => ({
    method: 'GET',
    path: '/books/search',
    query: '',
    headers: {},
    ...overrides,
  });

  let service: BookCatalogProxyService;
  let logged: string[];

  beforeAll(async () => {
    await upstream.start();
  });

  afterAll(async () => {
    await upstream.stop();
  });

  beforeEach(() => {
    upstream.reset();
    upstream.respondWith((_req, res) => {
      res.statusCode = 200;
      res.end();
    });
    service = serviceFor(upstream.baseUrl);
    logged = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((message) => {
      logged.push(String(message));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('forwards method, path and query string', async () => {
    await service.forward(
      get({ path: '/books/search', query: 'q=dune&maxResults=10' }),
    );

    expect(upstream.requests).toHaveLength(1);
    expect(upstream.requests[0].method).toBe('GET');
    expect(upstream.requests[0].url).toBe('/books/search?q=dune&maxResults=10');
  });

  it('forwards allowlisted headers only', async () => {
    await service.forward(
      get({
        headers: {
          authorization: 'Bearer token',
          cookie: 'refresh=secret',
          'content-type': 'application/json',
          'x-user-id': 'attacker',
          accept: 'application/json',
        },
      }),
    );

    const headers = upstream.requests[0].headers;
    expect(headers.authorization).toBe('Bearer token');
    expect(headers.accept).toBe('application/json');
    expect(headers['content-type']).toBe('application/json');
    expect(headers.cookie).toBeUndefined();
    expect(headers['x-user-id']).toBeUndefined();
  });

  it('preserves a non-empty POST body', async () => {
    const body = Buffer.from('{"note":true}');
    await service.forward(
      get({
        method: 'POST',
        path: '/books/import/google-books/vol-1',
        headers: { 'content-type': 'application/json' },
        body,
      }),
    );

    expect(upstream.requests[0].body).toBe(body.toString());
  });

  it('returns upstream 4xx unchanged', async () => {
    upstream.respondWith((_req, res) => {
      res.statusCode = 404;
      res.setHeader('content-type', 'application/json');
      res.end('{"message":"Book not found"}');
    });

    const response = await service.forward(
      get({ path: '/books/0192f5a0-0000-7000-8000-000000000099' }),
    );

    expect(response.status).toBe(404);
    expect(response.body.toString()).toBe('{"message":"Book not found"}');
  });

  it('maps an unreachable upstream to 502', async () => {
    service = serviceFor(unusedBaseUrl());

    await expect(service.forward(get())).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    expect(logged.join('\n')).toContain('upstream failed');
  });

  it('maps a timeout to 504', async () => {
    service = serviceFor(upstream.baseUrl, 50);
    upstream.respondWith((_req, _res) => {
      // Never answer; AbortSignal.timeout should fire.
    });

    await expect(service.forward(get())).rejects.toBeInstanceOf(
      GatewayTimeoutException,
    );
    expect(logged.join('\n')).toContain('timed out');
  });
});
