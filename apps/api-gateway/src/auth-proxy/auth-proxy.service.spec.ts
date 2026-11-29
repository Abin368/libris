import { gzipSync } from 'node:zlib';

import {
  BadGatewayException,
  GatewayTimeoutException,
  Logger,
} from '@nestjs/common';

import {
  MockUpstream,
  unusedBaseUrl,
} from '../../test/support/mock-upstream.js';
import { AuthProxyService } from './auth-proxy.service.js';
import type { AuthProxySettings } from './auth-proxy.settings.js';

describe('AuthProxyService', () => {
  const upstream = new MockUpstream();

  const serviceFor = (baseUrl: string, timeoutMs = 2000) =>
    new AuthProxyService({ baseUrl, timeoutMs } as AuthProxySettings);

  let service: AuthProxyService;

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
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('request', () => {
    it('keeps method, fixed path, query string and exact body bytes', async () => {
      const body = Buffer.from('{ "email" :"a@b.c",\n "n": 1.0 }');

      await service.forward({
        method: 'POST',
        path: '/auth/login',
        query: 'next=%2Fhome&tag=a&tag=b',
        headers: { 'content-type': 'application/json' },
        body,
      });

      expect(upstream.requests).toHaveLength(1);
      const [received] = upstream.requests;
      expect(received.method).toBe('POST');
      expect(received.url).toBe('/auth/login?next=%2Fhome&tag=a&tag=b');
      expect(received.body).toBe(body.toString());
      expect(received.headers['content-type']).toBe('application/json');
    });

    it('sends no "?" when there is no query', async () => {
      await service.forward({
        method: 'GET',
        path: '/auth/me',
        query: '',
        headers: {},
      });

      expect(upstream.requests[0].url).toBe('/auth/me');
    });

    it('forwards the Authorization and Cookie headers unchanged', async () => {
      await service.forward({
        method: 'GET',
        path: '/auth/me',
        query: '',
        headers: {
          authorization: 'Bearer abc.def.ghi',
          cookie: 'refresh_token=r1; other=2',
        },
      });

      expect(upstream.requests[0].headers.authorization).toBe(
        'Bearer abc.def.ghi',
      );
      expect(upstream.requests[0].headers.cookie).toBe(
        'refresh_token=r1; other=2',
      );
    });

    it('drops identity and other unlisted headers', async () => {
      await service.forward({
        method: 'GET',
        path: '/auth/me',
        query: '',
        headers: {
          authorization: 'Bearer t',
          'x-user-id': 'attacker',
          'x-user-role': 'admin',
          'x-forwarded-for': '6.6.6.6',
          host: 'evil.example',
        },
      });

      const { headers } = upstream.requests[0];
      expect(headers['x-user-id']).toBeUndefined();
      expect(headers['x-user-role']).toBeUndefined();
      expect(headers['x-forwarded-for']).toBeUndefined();
      expect(headers.host).toBe(new URL(upstream.baseUrl).host);
    });

    it('never sends a body with GET', async () => {
      await service.forward({
        method: 'GET',
        path: '/auth/me',
        query: '',
        headers: {},
        body: Buffer.from('ignored'),
      });

      expect(upstream.requests[0].body).toBe('');
    });
  });

  describe('response', () => {
    it('keeps status codes and body of upstream errors', async () => {
      upstream.respondWith((_req, res) => {
        res.statusCode = 401;
        res.setHeader('content-type', 'application/json');
        res.setHeader('www-authenticate', 'Bearer');
        res.end(
          '{"statusCode":401,"message":"Invalid or missing access token"}',
        );
      });

      const result = await service.forward({
        method: 'GET',
        path: '/auth/me',
        query: '',
        headers: {},
      });

      expect(result.status).toBe(401);
      expect(result.body.toString()).toBe(
        '{"statusCode":401,"message":"Invalid or missing access token"}',
      );
      expect(result.headers['content-type']).toBe('application/json');
      expect(result.headers['www-authenticate']).toBe('Bearer');
    });

    it.each([201, 204, 400, 409, 500, 503])(
      'passes status %i through',
      async (status) => {
        upstream.respondWith((_req, res) => {
          res.statusCode = status;
          res.end();
        });

        const result = await service.forward({
          method: 'POST',
          path: '/auth/register',
          query: '',
          headers: {},
        });

        expect(result.status).toBe(status);
      },
    );

    it('keeps several Set-Cookie headers separate and intact', async () => {
      const refresh =
        'refresh_token=abc; Max-Age=604800; Path=/auth; Expires=Sat, 05 Dec 2026 10:00:00 GMT; HttpOnly; SameSite=Strict';
      const other = 'other=1; Path=/; Secure';
      upstream.respondWith((_req, res) => {
        res.setHeader('set-cookie', [refresh, other]);
        res.end();
      });

      const result = await service.forward({
        method: 'POST',
        path: '/auth/login',
        query: '',
        headers: {},
      });

      expect(result.headers['set-cookie']).toEqual([refresh, other]);
    });

    it('does not add a set-cookie entry when upstream sets none', async () => {
      const result = await service.forward({
        method: 'GET',
        path: '/auth/me',
        query: '',
        headers: {},
      });

      expect(result.headers).not.toHaveProperty('set-cookie');
    });

    it('omits hop-by-hop and framing headers', async () => {
      upstream.respondWith((_req, res) => {
        res.setHeader('keep-alive', 'timeout=5');
        res.setHeader('cache-control', 'no-store');
        res.end('hello');
      });

      const result = await service.forward({
        method: 'GET',
        path: '/auth/me',
        query: '',
        headers: {},
      });

      expect(result.headers['cache-control']).toBe('no-store');
      for (const name of [
        'connection',
        'keep-alive',
        'transfer-encoding',
        'content-length',
      ]) {
        expect(result.headers).not.toHaveProperty(name);
      }
    });

    it('returns a decoded body without the stale content-encoding', async () => {
      upstream.respondWith((_req, res) => {
        res.setHeader('content-encoding', 'gzip');
        res.setHeader('content-type', 'application/json');
        res.end(gzipSync('{"ok":true}'));
      });

      const result = await service.forward({
        method: 'GET',
        path: '/auth/me',
        query: '',
        headers: {},
      });

      expect(result.body.toString()).toBe('{"ok":true}');
      expect(result.headers).not.toHaveProperty('content-encoding');
      expect(result.headers).not.toHaveProperty('content-length');
    });

    it('returns redirects as they are instead of following them', async () => {
      const other = new MockUpstream();
      await other.start();
      try {
        upstream.respondWith((_req, res) => {
          res.statusCode = 302;
          res.setHeader('location', `${other.baseUrl}/elsewhere`);
          res.end();
        });

        const result = await service.forward({
          method: 'GET',
          path: '/auth/me',
          query: '',
          headers: {},
        });

        expect(result.status).toBe(302);
        expect(result.headers.location).toBe(`${other.baseUrl}/elsewhere`);
        expect(other.requests).toHaveLength(0);
      } finally {
        await other.stop();
      }
    });
  });

  describe('failures', () => {
    it('rejects with a 504 when the auth-service does not answer in time', async () => {
      upstream.respondWith(() => {
        // Never responds.
      });

      const started = Date.now();
      await expect(
        serviceFor(upstream.baseUrl, 150).forward({
          method: 'GET',
          path: '/auth/me',
          query: '',
          headers: {},
        }),
      ).rejects.toBeInstanceOf(GatewayTimeoutException);
      expect(Date.now() - started).toBeLessThan(2000);
    });

    it('rejects with a 504 when the response body stalls', async () => {
      upstream.respondWith((_req, res) => {
        res.writeHead(200, { 'content-length': '100' });
        res.write('partial');
        // Never ends.
      });

      await expect(
        serviceFor(upstream.baseUrl, 150).forward({
          method: 'GET',
          path: '/auth/me',
          query: '',
          headers: {},
        }),
      ).rejects.toBeInstanceOf(GatewayTimeoutException);
    });

    it('rejects with a 502 when the auth-service is not reachable', async () => {
      const down = serviceFor(await unusedBaseUrl());

      await expect(
        down.forward({
          method: 'POST',
          path: '/auth/login',
          query: '',
          headers: {},
        }),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });

    it('rejects with a 502 when the connection is dropped mid-request', async () => {
      upstream.respondWith((_req, res) => {
        // Closes the socket without answering.
        res.destroy();
      });

      await expect(
        service.forward({
          method: 'GET',
          path: '/auth/me',
          query: '',
          headers: {},
        }),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });

    it('does not leak upstream addresses or error details in messages', async () => {
      const baseUrl = await unusedBaseUrl();
      const error = (await serviceFor(baseUrl)
        .forward({ method: 'GET', path: '/auth/me', query: '', headers: {} })
        .catch((e: unknown) => e)) as BadGatewayException;

      expect(error).toBeInstanceOf(BadGatewayException);
      const serialised = JSON.stringify(error.getResponse());
      expect(serialised).not.toContain('127.0.0.1');
      expect(serialised).not.toContain('ECONNREFUSED');
      expect(serialised).not.toContain(new URL(baseUrl).port);
      expect(serialised).not.toContain('stack');
    });
  });
});
