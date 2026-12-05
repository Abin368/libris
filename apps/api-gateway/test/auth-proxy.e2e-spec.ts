import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { appOptions } from './../src/app.setup.js';
import { AuthProxySettings } from './../src/auth-proxy/auth-proxy.settings.js';
import { MockUpstream, unusedBaseUrl } from './support/mock-upstream.js';

// Runs the real AppModule on Fastify against a local mock auth-service.
// Neither the real auth-service nor PostgreSQL is needed.
describe('Auth proxy (e2e)', () => {
  const upstream = new MockUpstream();
  const apps: NestFastifyApplication[] = [];

  const createApp = async (settings: {
    baseUrl: string;
    timeoutMs: number;
  }): Promise<NestFastifyApplication> => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AuthProxySettings)
      .useValue(settings)
      .compile();
    const app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
      appOptions,
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    apps.push(app);
    return app;
  };

  let app: NestFastifyApplication;

  beforeAll(async () => {
    await upstream.start();
    app = await createApp({ baseUrl: upstream.baseUrl, timeoutMs: 2000 });
  });

  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
    await upstream.stop();
  });

  beforeEach(() => {
    upstream.reset();
    upstream.respondWith((_req, res) => {
      res.statusCode = 200;
      res.end();
    });
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const http = () => request(app.getHttpServer());

  describe('routing and path rewriting', () => {
    it.each([
      ['post', '/api/auth/register', 'POST', '/auth/register'],
      ['post', '/api/auth/register/resend', 'POST', '/auth/register/resend'],
      ['post', '/api/auth/register/verify', 'POST', '/auth/register/verify'],
      ['post', '/api/auth/login', 'POST', '/auth/login'],
      ['post', '/api/auth/refresh', 'POST', '/auth/refresh'],
      ['post', '/api/auth/logout', 'POST', '/auth/logout'],
      ['get', '/api/auth/me', 'GET', '/auth/me'],
      ['get', '/api/auth/admins', 'GET', '/auth/admins'],
      ['post', '/api/auth/admins', 'POST', '/auth/admins'],
      [
        'post',
        '/api/auth/password-reset/request',
        'POST',
        '/auth/password-reset/request',
      ],
      [
        'post',
        '/api/auth/password-reset/resend',
        'POST',
        '/auth/password-reset/resend',
      ],
      [
        'post',
        '/api/auth/password-reset/verify',
        'POST',
        '/auth/password-reset/verify',
      ],
      [
        'post',
        '/api/auth/password-reset/complete',
        'POST',
        '/auth/password-reset/complete',
      ],
      [
        'get',
        '/api/auth/oauth/google/start',
        'GET',
        '/auth/oauth/google/start',
      ],
      [
        'get',
        '/api/auth/oauth/google/callback',
        'GET',
        '/auth/oauth/google/callback',
      ],
      [
        'post',
        '/api/auth/oauth/google/link',
        'POST',
        '/auth/oauth/google/link',
      ],
    ] as const)(
      '%s %s is forwarded as %s %s',
      async (verb, path, upstreamMethod, upstreamPath) => {
        await http()[verb](path);

        expect(upstream.requests).toHaveLength(1);
        expect(upstream.requests[0].method).toBe(upstreamMethod);
        expect(upstream.requests[0].url).toBe(upstreamPath);
      },
    );

    it.each([
      ['get', '/api/auth/login'],
      ['get', '/api/auth/register'],
      ['post', '/api/auth/me'],
      ['put', '/api/auth/admins'],
      ['delete', '/api/auth/admins'],
      ['put', '/api/auth/login'],
      ['delete', '/api/auth/me'],
      ['get', '/api/auth/unknown'],
      ['post', '/api/auth/login/extra'],
      ['get', '/api/auth'],
      ['post', '/auth/login'],
      ['get', '/auth/me'],
      ['get', '/api/other'],
      ['get', '/api/auth/password-reset/request'],
      ['post', '/api/auth/password-reset'],
      ['post', '/api/auth/password-reset/unknown'],
      ['post', '/api/auth/oauth/google/start'],
      ['get', '/api/auth/oauth/google'],
      ['get', '/api/auth/oauth/google/link'],
      ['post', '/api/auth/oauth/google/callback'],
    ] as const)(
      '%s %s is not proxied and never reaches the auth-service',
      async (verb, path) => {
        const response = await http()[verb](path);

        expect(response.status).toBe(404);
        expect(upstream.requests).toHaveLength(0);
      },
    );

    it('does not let encoded path tricks reach other upstream paths', async () => {
      const response = await http().get('/api/auth/me/..%2f..%2fadmin');

      expect(response.status).toBe(404);
      expect(upstream.requests).toHaveLength(0);
    });

    it('keeps the existing root route working', async () => {
      const response = await http().get('/');

      expect(response.status).toBe(200);
      expect(response.text).toBe('Hello World!');
      expect(upstream.requests).toHaveLength(0);
    });
  });

  describe('request preservation', () => {
    it('forwards the JSON body byte for byte', async () => {
      const raw =
        '{ "email":"user@example.com",\n  "password" : "p\\u00e4ss" }';

      await http()
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send(raw);

      expect(upstream.requests[0].body).toBe(raw);
      expect(upstream.requests[0].headers['content-type']).toContain(
        'application/json',
      );
    });

    it('forwards query parameters unchanged', async () => {
      await http().get('/api/auth/me?a=1&b=two%20words&a=3&empty=');

      expect(upstream.requests[0].url).toBe(
        '/auth/me?a=1&b=two%20words&a=3&empty=',
      );
    });

    it('forwards the Authorization header', async () => {
      await http()
        .get('/api/auth/me')
        .set('Authorization', 'Bearer header.payload.signature');

      expect(upstream.requests[0].headers.authorization).toBe(
        'Bearer header.payload.signature',
      );
    });

    it('forwards Authorization on GET /api/auth/admins', async () => {
      await http()
        .get('/api/auth/admins')
        .set('Authorization', 'Bearer admin.access.token');

      expect(upstream.requests[0].url).toBe('/auth/admins');
      expect(upstream.requests[0].headers.authorization).toBe(
        'Bearer admin.access.token',
      );
    });

    it('forwards Authorization and body on POST /api/auth/admins', async () => {
      const raw =
        '{"email":"new-admin@example.com","temporaryPassword":"TemporaryPass12"}';

      await http()
        .post('/api/auth/admins')
        .set('Authorization', 'Bearer admin.access.token')
        .set('Content-Type', 'application/json')
        .send(raw);

      expect(upstream.requests[0].url).toBe('/auth/admins');
      expect(upstream.requests[0].method).toBe('POST');
      expect(upstream.requests[0].headers.authorization).toBe(
        'Bearer admin.access.token',
      );
      expect(upstream.requests[0].body).toBe(raw);
    });

    it('forwards the refresh cookie sent by the browser', async () => {
      await http()
        .post('/api/auth/refresh')
        .set('Cookie', 'refresh_token=raw-token');

      expect(upstream.requests[0].headers.cookie).toBe(
        'refresh_token=raw-token',
      );
    });

    it('does not trust or forward client identity headers', async () => {
      await http()
        .get('/api/auth/me')
        .set('Authorization', 'Bearer t')
        .set('x-user-id', 'someone-else')
        .set('x-user-email', 'admin@example.com');

      const { headers } = upstream.requests[0];
      expect(headers.authorization).toBe('Bearer t');
      expect(headers['x-user-id']).toBeUndefined();
      expect(headers['x-user-email']).toBeUndefined();
    });

    it('answers invalid JSON itself with 400 without calling the auth-service', async () => {
      const response = await http()
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{ not json');

      expect(response.status).toBe(400);
      expect(upstream.requests).toHaveLength(0);
    });

    it('forwards a POST without a body (refresh, logout)', async () => {
      await http().post('/api/auth/logout');

      expect(upstream.requests[0].body).toBe('');
    });
  });

  describe('response preservation', () => {
    it.each([
      ['/api/auth/register', 200],
      ['/api/auth/register/verify', 201],
      ['/api/auth/login', 200],
      ['/api/auth/refresh', 200],
      ['/api/auth/logout', 204],
      ['/api/auth/admins', 201],
      ['/api/auth/admins', 403],
      ['/api/auth/admins', 409],
    ] as const)(
      "POST %s keeps upstream status %i (not Nest's POST default)",
      async (path, status) => {
        upstream.respondWith((_req, res) => {
          res.statusCode = status;
          res.end();
        });

        const response = await http().post(path);

        expect(response.status).toBe(status);
      },
    );

    it('keeps the JSON body, content type and cache headers', async () => {
      upstream.respondWith((_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.setHeader('cache-control', 'no-store');
        res.end(
          '{"accessToken":"a.b.c","tokenType":"Bearer","expiresIn":900,"user":{"id":"u1","role":"USER"}}',
        );
      });

      const response = await http().post('/api/auth/login');

      expect(response.headers['content-type']).toBe(
        'application/json; charset=utf-8',
      );
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({
        accessToken: 'a.b.c',
        tokenType: 'Bearer',
        expiresIn: 900,
        user: { id: 'u1', role: 'USER' },
      });
    });

    it('preserves multiple Set-Cookie headers with all attributes', async () => {
      const refresh =
        'refresh_token=abc.def; Max-Age=604800; Path=/api/auth; Expires=Sat, 05 Dec 2026 10:00:00 GMT; HttpOnly; SameSite=Strict';
      const other = 'session_hint=1; Path=/; Secure; SameSite=Lax';
      upstream.respondWith((_req, res) => {
        res.statusCode = 200;
        res.setHeader('set-cookie', [refresh, other]);
        res.end();
      });

      const response = await http().post('/api/auth/login');

      expect(response.headers['set-cookie']).toEqual([refresh, other]);
    });

    it('passes cookie-clearing responses through', async () => {
      const cleared =
        'refresh_token=; Path=/api/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict';
      upstream.respondWith((_req, res) => {
        res.statusCode = 204;
        res.setHeader('set-cookie', cleared);
        res.end();
      });

      const response = await http().post('/api/auth/logout');

      expect(response.status).toBe(204);
      expect(response.headers['set-cookie']).toEqual([cleared]);
    });

    it.each([
      [400, 'Bad Request'],
      [401, 'Unauthorized'],
      [409, 'Conflict'],
      [500, 'Internal Server Error'],
    ] as const)(
      'relays upstream error %i with its own body',
      async (status, error) => {
        const payload = { statusCode: status, error, message: 'from upstream' };
        upstream.respondWith((_req, res) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(payload));
        });

        const response = await http().post('/api/auth/login');

        expect(response.status).toBe(status);
        expect(response.body).toEqual(payload);
      },
    );
  });

  describe('upstream failures', () => {
    it('answers 502 with a generic body when the auth-service is down', async () => {
      const down = await createApp({
        baseUrl: await unusedBaseUrl(),
        timeoutMs: 2000,
      });

      const response = await request(down.getHttpServer())
        .post('/api/auth/login')
        .set('Authorization', 'Bearer secret-token');

      expect(response.status).toBe(502);
      expect(response.body).toEqual({
        statusCode: 502,
        error: 'Bad Gateway',
        message: 'Authentication service is unavailable',
      });
      expect(response.text).not.toMatch(
        /127\.0\.0\.1|ECONNREFUSED|secret-token|at /,
      );
    });

    it('answers 504 instead of hanging when the auth-service is silent', async () => {
      upstream.respondWith(() => {
        // Never responds.
      });
      const impatient = await createApp({
        baseUrl: upstream.baseUrl,
        timeoutMs: 200,
      });

      const started = Date.now();
      const response = await request(impatient.getHttpServer()).get(
        '/api/auth/me',
      );

      expect(response.status).toBe(504);
      expect(response.body).toEqual({
        statusCode: 504,
        error: 'Gateway Timeout',
        message: 'Authentication service timed out',
      });
      expect(Date.now() - started).toBeLessThan(2000);
    });
  });
});
