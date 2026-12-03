import { Logger } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { appOptions } from './../src/app.setup.js';
import { AuthProxySettings } from './../src/auth-proxy/auth-proxy.settings.js';
import { UserProxySettings } from './../src/user-proxy/user-proxy.settings.js';
import { MockUpstream, unusedBaseUrl } from './support/mock-upstream.js';

// Runs the real AppModule on Fastify against local mock auth- and
// user-services. Neither real service nor PostgreSQL is needed.
describe('User proxy (e2e)', () => {
  const userUpstream = new MockUpstream();
  const authUpstream = new MockUpstream();
  const apps: NestFastifyApplication[] = [];

  const createApp = async (
    userSettings: { baseUrl: string; timeoutMs: number },
    authBaseUrl = authUpstream.baseUrl,
  ): Promise<NestFastifyApplication> => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AuthProxySettings)
      .useValue({ baseUrl: authBaseUrl, timeoutMs: 2000 })
      .overrideProvider(UserProxySettings)
      .useValue(userSettings)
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
  let logged: string[];

  beforeAll(async () => {
    await userUpstream.start();
    await authUpstream.start();
    app = await createApp({ baseUrl: userUpstream.baseUrl, timeoutMs: 2000 });
  });

  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
    await userUpstream.stop();
    await authUpstream.stop();
  });

  beforeEach(() => {
    for (const upstream of [userUpstream, authUpstream]) {
      upstream.reset();
      upstream.respondWith((_req, res) => {
        res.statusCode = 200;
        res.end();
      });
    }
    logged = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((message) => {
      logged.push(String(message));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const http = () => request(app.getHttpServer());

  const profileJson =
    '{"id":"0192f5a0-0000-7000-8000-000000000001","displayName":"Reader","bio":null,"avatarUrl":null,"createdAt":"2026-01-01T00:00:00.000Z","updatedAt":"2026-01-01T00:00:00.000Z"}';

  describe('routing', () => {
    it('forwards GET /api/users/me to GET /profiles/me', async () => {
      userUpstream.respondWith((_req, res) => {
        res.setHeader('content-type', 'application/json');
        res.setHeader('cache-control', 'no-store');
        res.end(profileJson);
      });

      const response = await http()
        .get('/api/users/me')
        .set('Authorization', 'Bearer a.b.c');

      expect(userUpstream.requests).toHaveLength(1);
      expect(userUpstream.requests[0].method).toBe('GET');
      expect(userUpstream.requests[0].url).toBe('/profiles/me');
      expect(response.status).toBe(200);
      expect(response.text).toBe(profileJson);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['content-type']).toContain('application/json');
      expect(authUpstream.requests).toHaveLength(0);
    });

    it('forwards GET /api/users/:userId to GET /profiles/:userId', async () => {
      const userId = '0192f5a0-0000-7000-8000-000000000001';
      userUpstream.respondWith((_req, res) => {
        res.setHeader('content-type', 'application/json');
        res.end(profileJson);
      });

      const response = await http()
        .get(`/api/users/${userId}`)
        .set('Authorization', 'Bearer a.b.c');

      expect(userUpstream.requests).toHaveLength(1);
      expect(userUpstream.requests[0].method).toBe('GET');
      expect(userUpstream.requests[0].url).toBe(`/profiles/${userId}`);
      expect(response.status).toBe(200);
      expect(response.text).toBe(profileJson);
    });

    it('forwards POST /api/users/profiles/batch to POST /profiles/batch', async () => {
      const raw = '{"ids":["0192f5a0-0000-7000-8000-000000000001"]}';
      userUpstream.respondWith((_req, res) => {
        res.setHeader('content-type', 'application/json');
        res.end('{"items":[]}');
      });

      const response = await http()
        .post('/api/users/profiles/batch')
        .set('Authorization', 'Bearer a.b.c')
        .set('Content-Type', 'application/json')
        .send(raw);

      expect(userUpstream.requests).toHaveLength(1);
      expect(userUpstream.requests[0].method).toBe('POST');
      expect(userUpstream.requests[0].url).toBe('/profiles/batch');
      expect(userUpstream.requests[0].body).toBe(raw);
      expect(response.status).toBe(200);
      expect(response.text).toBe('{"items":[]}');
    });

    it('forwards PATCH /api/users/me to PATCH /profiles/me, keeping the body byte for byte', async () => {
      const raw = '{ "displayName" : "Zo\\u00eb",\n  "bio": null }';
      userUpstream.respondWith((_req, res) => {
        res.setHeader('content-type', 'application/json');
        res.setHeader('cache-control', 'no-store');
        res.end(profileJson);
      });

      const response = await http()
        .patch('/api/users/me')
        .set('Authorization', 'Bearer a.b.c')
        .set('Content-Type', 'application/json')
        .send(raw);

      expect(userUpstream.requests).toHaveLength(1);
      const [received] = userUpstream.requests;
      expect(received.method).toBe('PATCH');
      expect(received.url).toBe('/profiles/me');
      expect(received.body).toBe(raw);
      expect(received.headers['content-type']).toContain('application/json');
      expect(response.status).toBe(200);
      expect(response.text).toBe(profileJson);
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('keeps the upstream status instead of a Nest default', async () => {
      userUpstream.respondWith((_req, res) => {
        res.statusCode = 204;
        res.end();
      });

      const response = await http()
        .patch('/api/users/me')
        .set('Content-Type', 'application/json')
        .send('{"bio":null}');

      expect(response.status).toBe(204);
    });

    it('does not forward the query string', async () => {
      await http().get('/api/users/me?id=victim&userId=victim');

      expect(userUpstream.requests[0].url).toBe('/profiles/me');
    });

    it.each([
      ['get', '/api/users'],
      ['get', '/api/users/'],
      ['get', '/api/users/me/extra'],
      ['get', '/api/users/me/..%2f..%2fadmin'],
      ['post', '/api/users/profiles/batch/extra'],
      ['post', '/api/users/me'],
      ['put', '/api/users/me'],
      ['delete', '/api/users/me'],
      ['post', '/api/users'],
      ['get', '/api/profiles/me'],
      ['get', '/profiles/me'],
      ['patch', '/profiles/me'],
    ] as const)(
      '%s %s is not proxied and never reaches the user-service',
      async (verb, path) => {
        const response = await http()
          [verb](path)
          .set('Authorization', 'Bearer a.b.c');

        expect(response.status).toBe(404);
        expect(userUpstream.requests).toHaveLength(0);
        expect(authUpstream.requests).toHaveLength(0);
      },
    );
  });

  describe('header policy', () => {
    it('forwards Authorization and the other allow-listed headers', async () => {
      await http()
        .get('/api/users/me')
        .set('Authorization', 'Bearer header.payload.signature')
        .set('Accept', 'application/json')
        .set('Accept-Language', 'en-GB')
        .set('User-Agent', 'e2e-agent/1.0');

      const { headers } = userUpstream.requests[0];
      expect(headers.authorization).toBe('Bearer header.payload.signature');
      expect(headers.accept).toBe('application/json');
      expect(headers['accept-language']).toBe('en-GB');
      expect(headers['user-agent']).toBe('e2e-agent/1.0');
    });

    it('does not forward the refresh-token cookie or any cookie', async () => {
      await http()
        .get('/api/users/me')
        .set('Authorization', 'Bearer a.b.c')
        .set('Cookie', 'refresh_token=secret-refresh-value; theme=dark');
      await http()
        .patch('/api/users/me')
        .set('Authorization', 'Bearer a.b.c')
        .set('Cookie', 'refresh_token=secret-refresh-value')
        .set('Content-Type', 'application/json')
        .send('{"bio":"x"}');

      expect(userUpstream.requests).toHaveLength(2);
      for (const { headers } of userUpstream.requests) {
        expect(headers.cookie).toBeUndefined();
        expect(JSON.stringify(headers)).not.toContain('secret-refresh-value');
      }
    });

    it('does not forward spoofed identity headers', async () => {
      const spoofed = {
        'x-user-id': '00000000-0000-4000-8000-000000000000',
        'x-forwarded-user': '00000000-0000-4000-8000-000000000000',
        'x-user-role': 'admin',
        'x-authenticated-user': 'attacker',
        'x-forwarded-for': '6.6.6.6',
      };

      for (const method of ['get', 'patch'] as const) {
        const req = http()
          [method]('/api/users/me')
          .set('Authorization', 'Bearer a.b.c');
        for (const [name, value] of Object.entries(spoofed)) {
          req.set(name, value);
        }
        await (method === 'patch'
          ? req.set('Content-Type', 'application/json').send('{"bio":"x"}')
          : req);
      }

      expect(userUpstream.requests).toHaveLength(2);
      for (const { headers } of userUpstream.requests) {
        for (const name of Object.keys(spoofed)) {
          expect(headers).not.toHaveProperty(name);
        }
        expect(headers.authorization).toBe('Bearer a.b.c');
      }
    });

    it('sends no identity header of its own, even without a token', async () => {
      await http().get('/api/users/me');

      const names = Object.keys(userUpstream.requests[0].headers);
      expect(
        names.filter((n) => /user-id|forwarded-user|identity/i.test(n)),
      ).toEqual([]);
      expect(userUpstream.requests[0].headers.authorization).toBeUndefined();
    });
  });

  describe('upstream responses', () => {
    it('passes an upstream 401 through unchanged', async () => {
      const body =
        '{"statusCode":401,"error":"Unauthorized","message":"Invalid or missing access token"}';
      userUpstream.respondWith((_req, res) => {
        res.statusCode = 401;
        res.setHeader('content-type', 'application/json');
        res.end(body);
      });

      const response = await http().get('/api/users/me');

      expect(response.status).toBe(401);
      expect(response.text).toBe(body);
    });

    it('passes an upstream 400 through unchanged', async () => {
      const body =
        '{"statusCode":400,"error":"Bad Request","message":"Validation failed"}';
      userUpstream.respondWith((_req, res) => {
        res.statusCode = 400;
        res.setHeader('content-type', 'application/json');
        res.end(body);
      });

      const response = await http()
        .patch('/api/users/me')
        .set('Authorization', 'Bearer a.b.c')
        .set('Content-Type', 'application/json')
        .send('{}');

      expect(response.status).toBe(400);
      expect(response.text).toBe(body);
    });

    it.each([404, 500, 503])(
      'passes an upstream %i through',
      async (status) => {
        userUpstream.respondWith((_req, res) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(`{"statusCode":${status}}`);
        });

        const response = await http().get('/api/users/me');

        expect(response.status).toBe(status);
        expect(response.text).toBe(`{"statusCode":${status}}`);
      },
    );

    it('does not follow upstream redirects', async () => {
      userUpstream.respondWith((_req, res) => {
        res.statusCode = 302;
        res.setHeader('location', `${authUpstream.baseUrl}/elsewhere`);
        res.end();
      });

      const response = await http().get('/api/users/me').redirects(0);

      expect(response.status).toBe(302);
      expect(authUpstream.requests).toHaveLength(0);
    });
  });

  describe('failures', () => {
    it('answers 504 when the user-service times out', async () => {
      const slow = await createApp({
        baseUrl: userUpstream.baseUrl,
        timeoutMs: 150,
      });
      userUpstream.respondWith(() => {
        // Never responds.
      });

      const response = await request(slow.getHttpServer())
        .get('/api/users/me')
        .set('Authorization', 'Bearer secret.token.value');

      expect(response.status).toBe(504);
      expect(response.body).toMatchObject({ statusCode: 504 });
      expect(response.text).not.toContain('127.0.0.1');
      expect(logged.join('\n')).not.toMatch(/secret\.token/);
    });

    it('answers 502 when the user-service is unavailable', async () => {
      const down = await createApp({
        baseUrl: await unusedBaseUrl(),
        timeoutMs: 1000,
      });

      const response = await request(down.getHttpServer())
        .patch('/api/users/me')
        .set('Authorization', 'Bearer secret.token.value')
        .set('Content-Type', 'application/json')
        .send('{"bio":"private-profile-text"}');

      expect(response.status).toBe(502);
      expect(response.body).toMatchObject({ statusCode: 502 });
      expect(response.text).not.toMatch(/127\.0\.0\.1|ECONNREFUSED|stack/);
      expect(logged.join('\n')).not.toMatch(
        /secret\.token|private-profile-text/,
      );
    });
  });

  describe('existing gateway behaviour', () => {
    it('still proxies the auth routes to the auth-service, with cookies', async () => {
      authUpstream.respondWith((_req, res) => {
        res.statusCode = 200;
        res.setHeader('set-cookie', [
          'refresh_token=abc; HttpOnly; Path=/auth',
        ]);
        res.end('{"accessToken":"x"}');
      });

      const response = await http()
        .post('/api/auth/login')
        .set('Cookie', 'refresh_token=old')
        .set('Content-Type', 'application/json')
        .send('{"email":"a@b.c","password":"pw"}');

      expect(response.status).toBe(200); // not Nest's POST default of 201
      expect(authUpstream.requests[0].url).toBe('/auth/login');
      expect(authUpstream.requests[0].headers.cookie).toBe('refresh_token=old');
      expect(response.headers['set-cookie']).toEqual([
        'refresh_token=abc; HttpOnly; Path=/auth',
      ]);
      expect(userUpstream.requests).toHaveLength(0);
    });

    it('still proxies GET /api/auth/me to the auth-service', async () => {
      await http().get('/api/auth/me');

      expect(authUpstream.requests[0].url).toBe('/auth/me');
      expect(userUpstream.requests).toHaveLength(0);
    });

    it('keeps the root route working', async () => {
      const response = await http().get('/');

      expect(response.status).toBe(200);
      expect(response.text).toBe('Hello World!');
    });
  });
});
