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
import type { UserUpstreamRequest } from './user-proxy.service.js';
import { UserProxyService } from './user-proxy.service.js';
import type { UserProxySettings } from './user-proxy.settings.js';

describe('UserProxyService', () => {
  const upstream = new MockUpstream();

  const serviceFor = (baseUrl: string, timeoutMs = 2000) =>
    new UserProxyService({ baseUrl, timeoutMs } as UserProxySettings);

  const get = (
    overrides: Partial<UserUpstreamRequest> = {},
  ): UserUpstreamRequest => ({
    method: 'GET',
    path: '/profiles/me',
    headers: {},
    ...overrides,
  });

  let service: UserProxyService;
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

  describe('request', () => {
    it('calls the fixed upstream path with the same method', async () => {
      await service.forward(get());
      await service.forward(get({ method: 'PATCH' }));

      expect(upstream.requests.map((r) => [r.method, r.url])).toEqual([
        ['GET', '/profiles/me'],
        ['PATCH', '/profiles/me'],
      ]);
    });

    it('sends the exact body bytes with PATCH', async () => {
      const body = Buffer.from('{ "displayName" :"Zoë",\n "bio": null }');

      await service.forward(
        get({
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body,
        }),
      );

      expect(upstream.requests[0].body).toBe(body.toString());
      expect(upstream.requests[0].headers['content-type']).toBe(
        'application/json',
      );
    });

    it('never sends a body with GET', async () => {
      await service.forward(get({ body: Buffer.from('ignored') }));

      expect(upstream.requests[0].body).toBe('');
    });

    it('sends no body for an empty PATCH body', async () => {
      await service.forward(get({ method: 'PATCH', body: Buffer.alloc(0) }));

      expect(upstream.requests[0].body).toBe('');
    });

    it('does not forward a query string', async () => {
      // The request type has no query; a stray URL part cannot be smuggled in.
      await service.forward(get());

      expect(upstream.requests[0].url).toBe('/profiles/me');
    });

    it('forwards the Authorization header unchanged', async () => {
      await service.forward(
        get({ headers: { authorization: 'Bearer abc.def.ghi' } }),
      );

      expect(upstream.requests[0].headers.authorization).toBe(
        'Bearer abc.def.ghi',
      );
    });

    it('forwards exactly the allow-listed headers', async () => {
      await service.forward(
        get({
          headers: {
            authorization: 'Bearer t',
            'content-type': 'application/json',
            accept: 'application/json',
            'accept-language': 'en-GB',
            'user-agent': 'test-agent/1.0',
          },
        }),
      );

      const { headers } = upstream.requests[0];
      expect(headers.authorization).toBe('Bearer t');
      expect(headers['content-type']).toBe('application/json');
      expect(headers.accept).toBe('application/json');
      expect(headers['accept-language']).toBe('en-GB');
      expect(headers['user-agent']).toBe('test-agent/1.0');
    });

    it('never forwards cookies, including the refresh-token cookie', async () => {
      await service.forward(
        get({
          headers: {
            authorization: 'Bearer t',
            cookie: 'refresh_token=secret-refresh; other=2',
          },
        }),
      );

      const { headers } = upstream.requests[0];
      expect(headers.cookie).toBeUndefined();
      expect(JSON.stringify(headers)).not.toContain('secret-refresh');
    });

    it('drops identity headers, forwarding headers, host and anything unlisted', async () => {
      await service.forward(
        get({
          headers: {
            authorization: 'Bearer t',
            'x-user-id': 'attacker',
            'x-forwarded-user': 'attacker',
            'x-user-role': 'admin',
            'x-auth-user': 'attacker',
            'x-forwarded-for': '6.6.6.6',
            'x-forwarded-host': 'evil.example',
            forwarded: 'for=6.6.6.6',
            host: 'evil.example',
            'content-length': '999',
            connection: 'keep-alive, x-user-id',
            'keep-alive': 'timeout=5',
            'transfer-encoding': 'chunked',
            upgrade: 'websocket',
            te: 'trailers',
            'proxy-authorization': 'Basic abc',
            origin: 'https://evil.example',
            referer: 'https://evil.example/',
            'x-custom': 'value',
          },
        }),
      );

      const { headers } = upstream.requests[0];
      for (const name of [
        'x-user-id',
        'x-forwarded-user',
        'x-user-role',
        'x-auth-user',
        'x-forwarded-for',
        'x-forwarded-host',
        'forwarded',
        'content-length',
        'keep-alive',
        'transfer-encoding',
        'upgrade',
        'te',
        'proxy-authorization',
        'origin',
        'referer',
        'x-custom',
      ]) {
        expect(headers).not.toHaveProperty(name);
      }
      expect(headers.host).toBe(new URL(upstream.baseUrl).host);
      expect(headers.authorization).toBe('Bearer t');
    });

    it('does not generate any identity header of its own', async () => {
      await service.forward(get({ headers: { authorization: 'Bearer t' } }));

      const names = Object.keys(upstream.requests[0].headers);
      expect(
        names.filter((n) => /^x-|user-id|identity|forwarded/i.test(n)),
      ).toEqual([]);
    });

    it('ignores repeated (array-valued) allow-listed headers instead of guessing', async () => {
      await service.forward(
        get({ headers: { authorization: ['Bearer a', 'Bearer b'] } }),
      );

      expect(upstream.requests[0].headers.authorization).toBeUndefined();
    });
  });

  describe('response', () => {
    it('keeps status, body and headers of upstream errors', async () => {
      upstream.respondWith((_req, res) => {
        res.statusCode = 401;
        res.setHeader('content-type', 'application/json');
        res.end(
          '{"statusCode":401,"error":"Unauthorized","message":"Invalid or missing access token"}',
        );
      });

      const result = await service.forward(get());

      expect(result.status).toBe(401);
      expect(result.body.toString()).toBe(
        '{"statusCode":401,"error":"Unauthorized","message":"Invalid or missing access token"}',
      );
      expect(result.headers['content-type']).toBe('application/json');
    });

    it.each([200, 400, 404, 500, 503])(
      'passes status %i through',
      async (status) => {
        upstream.respondWith((_req, res) => {
          res.statusCode = status;
          res.end();
        });

        expect((await service.forward(get())).status).toBe(status);
      },
    );

    it('preserves Cache-Control: no-store', async () => {
      upstream.respondWith((_req, res) => {
        res.setHeader('cache-control', 'no-store');
        res.setHeader('content-type', 'application/json');
        res.end('{"id":"x"}');
      });

      const result = await service.forward(get());

      expect(result.headers['cache-control']).toBe('no-store');
      expect(result.body.toString()).toBe('{"id":"x"}');
    });

    it('omits hop-by-hop and framing headers', async () => {
      upstream.respondWith((_req, res) => {
        res.setHeader('keep-alive', 'timeout=5');
        res.setHeader('cache-control', 'no-store');
        res.end('hello');
      });

      const result = await service.forward(get());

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

    it('keeps several Set-Cookie headers separate (not expected, but never merged)', async () => {
      upstream.respondWith((_req, res) => {
        res.setHeader('set-cookie', ['a=1; Path=/; HttpOnly', 'b=2; Path=/']);
        res.end();
      });

      const result = await service.forward(get());

      expect(result.headers['set-cookie']).toEqual([
        'a=1; Path=/; HttpOnly',
        'b=2; Path=/',
      ]);
    });

    it('adds no set-cookie entry when upstream sets none', async () => {
      expect(await service.forward(get())).toMatchObject({
        headers: expect.not.objectContaining({
          'set-cookie': expect.anything(),
        }),
      });
    });

    it('returns a decoded body without the stale content-encoding', async () => {
      upstream.respondWith((_req, res) => {
        res.setHeader('content-encoding', 'gzip');
        res.setHeader('content-type', 'application/json');
        res.end(gzipSync('{"ok":true}'));
      });

      const result = await service.forward(get());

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

        const result = await service.forward(get());

        expect(result.status).toBe(302);
        expect(result.headers.location).toBe(`${other.baseUrl}/elsewhere`);
        expect(other.requests).toHaveLength(0);
      } finally {
        await other.stop();
      }
    });
  });

  describe('failures', () => {
    it('rejects with a 504 when the user-service does not answer in time', async () => {
      upstream.respondWith(() => {
        // Never responds.
      });

      const started = Date.now();
      await expect(
        serviceFor(upstream.baseUrl, 150).forward(get()),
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
        serviceFor(upstream.baseUrl, 150).forward(get()),
      ).rejects.toBeInstanceOf(GatewayTimeoutException);
    });

    it('rejects with a 502 when the user-service is not reachable', async () => {
      const down = serviceFor(await unusedBaseUrl());

      await expect(down.forward(get())).rejects.toBeInstanceOf(
        BadGatewayException,
      );
    });

    it('rejects with a 502 when the connection is dropped mid-request', async () => {
      upstream.respondWith((_req, res) => {
        res.destroy();
      });

      await expect(service.forward(get())).rejects.toBeInstanceOf(
        BadGatewayException,
      );
    });

    it('does not leak upstream addresses or error details in messages', async () => {
      const baseUrl = await unusedBaseUrl();
      const error = (await serviceFor(baseUrl)
        .forward(get())
        .catch((e: unknown) => e)) as BadGatewayException;

      expect(error).toBeInstanceOf(BadGatewayException);
      const serialised = JSON.stringify(error.getResponse());
      expect(serialised).not.toContain('127.0.0.1');
      expect(serialised).not.toContain('ECONNREFUSED');
      expect(serialised).not.toContain(new URL(baseUrl).port);
      expect(serialised).not.toContain('stack');
    });

    it('logs neither tokens, cookies nor profile content', async () => {
      const token = 'Bearer very.secret.token';
      const body = Buffer.from('{"bio":"private-profile-text"}');
      const down = serviceFor(await unusedBaseUrl());

      await down
        .forward(
          get({
            method: 'PATCH',
            headers: {
              authorization: token,
              cookie: 'refresh_token=secret-refresh',
              'content-type': 'application/json',
            },
            body,
          }),
        )
        .catch(() => undefined);
      upstream.respondWith(() => undefined);
      await serviceFor(upstream.baseUrl, 100)
        .forward(
          get({ method: 'PATCH', headers: { authorization: token }, body }),
        )
        .catch(() => undefined);

      expect(logged).toHaveLength(2);
      const output = logged.join('\n');
      expect(output).toContain('PATCH /profiles/me upstream failed');
      expect(output).toContain('PATCH /profiles/me upstream timed out');
      expect(output).not.toMatch(
        /very\.secret|secret-refresh|private-profile-text|Bearer/,
      );
    });
  });
});
