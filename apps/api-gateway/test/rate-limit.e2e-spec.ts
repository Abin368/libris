import { Logger } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { appOptions } from './../src/app.setup.js';
import { AuthProxySettings } from './../src/auth-proxy/auth-proxy.settings.js';
import {
  RateLimitSettings,
  type StoreFailureMode,
} from './../src/rate-limit/rate-limit.settings.js';
import { MockUpstream } from './support/mock-upstream.js';

// Runs the real AppModule on Fastify against a local mock auth-service, with
// small limits so they can be exceeded quickly. Each test gets a fresh app and
// therefore fresh in-memory counters.
describe('Auth rate limiting (e2e)', () => {
  const upstream = new MockUpstream();
  const WINDOW_MS = 60_000;
  const LIMITS = {
    login: 3,
    register: 2,
    refresh: 4,
    oauthStart: 3,
  } as const;

  let app: NestFastifyApplication;

  interface AppOptions {
    trustedProxies?: string[];
    storeFailureMode?: StoreFailureMode;
    storage?: { increment: () => Promise<never> };
  }

  const createApp = async (options: AppOptions = {}) => {
    const settings: RateLimitSettings = {
      policies: {
        login: { limit: LIMITS.login, windowMs: WINDOW_MS },
        register: { limit: LIMITS.register, windowMs: WINDOW_MS },
        refresh: { limit: LIMITS.refresh, windowMs: WINDOW_MS },
        passwordResetRequest: { limit: 5, windowMs: WINDOW_MS },
        passwordResetVerify: { limit: 20, windowMs: WINDOW_MS },
        passwordResetComplete: { limit: 10, windowMs: WINDOW_MS },
        oauthStart: { limit: LIMITS.oauthStart, windowMs: WINDOW_MS },
        adminCreate: { limit: 10, windowMs: WINDOW_MS },
        userProfileLookup: { limit: 60, windowMs: WINDOW_MS },
        socialDiscovery: { limit: 60, windowMs: WINDOW_MS },
        socialFriendRequest: { limit: 30, windowMs: WINDOW_MS },
        socialEngagement: { limit: 120, windowMs: WINDOW_MS },
        socialActivityRead: { limit: 120, windowMs: WINDOW_MS },
      },
      storeFailureMode: options.storeFailureMode ?? 'closed',
      trustedProxies: options.trustedProxies ?? [],
    };
    let builder = Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AuthProxySettings)
      .useValue({ baseUrl: upstream.baseUrl, timeoutMs: 2000 })
      .overrideProvider(RateLimitSettings)
      .useValue(settings);
    if (options.storage) {
      builder = builder
        .overrideProvider(ThrottlerStorage)
        .useValue(options.storage);
    }
    const moduleRef = await builder.compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
      appOptions,
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  };

  const http = () => request(app.getHttpServer());

  const post = (path: string, headers: Record<string, string> = {}) => {
    const req = http().post(path);
    for (const [name, value] of Object.entries(headers)) {
      req.set(name, value);
    }
    return req;
  };

  const get = (path: string, headers: Record<string, string> = {}) => {
    const req = http().get(path);
    for (const [name, value] of Object.entries(headers)) {
      req.set(name, value);
    }
    return req;
  };

  /** Sends `count` requests one after another and returns their statuses. */
  const postRepeatedly = async (
    path: string,
    count: number,
    headers: (i: number) => Record<string, string> = () => ({}),
  ) => {
    const statuses: number[] = [];
    for (let i = 0; i < count; i++) {
      statuses.push((await post(path, headers(i))).status);
    }
    return statuses;
  };

  const getRepeatedly = async (path: string, count: number) => {
    const statuses: number[] = [];
    for (let i = 0; i < count; i++) {
      statuses.push((await get(path)).status);
    }
    return statuses;
  };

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
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await app?.close();
    vi.restoreAllMocks();
  });

  describe('requests within the limit', () => {
    it.each([
      ['/api/auth/login', LIMITS.login],
      ['/api/auth/register', LIMITS.register],
      ['/api/auth/refresh', LIMITS.refresh],
    ] as const)(
      'POST %s allows %i requests and proxies them',
      async (path, limit) => {
        await createApp();

        const statuses = await postRepeatedly(path, limit);

        expect(statuses).toEqual(Array(limit).fill(200));
        expect(upstream.requests).toHaveLength(limit);
      },
    );

    it('reports the remaining allowance', async () => {
      await createApp();

      const response = await post('/api/auth/login');

      expect(response.headers['x-ratelimit-limit']).toBe(String(LIMITS.login));
      expect(response.headers['x-ratelimit-remaining']).toBe(
        String(LIMITS.login - 1),
      );
    });
  });

  describe('requests over the limit', () => {
    it.each([
      ['/api/auth/login', LIMITS.login],
      ['/api/auth/register', LIMITS.register],
      ['/api/auth/refresh', LIMITS.refresh],
    ] as const)(
      'POST %s answers 429 after %i requests',
      async (path, limit) => {
        await createApp();
        await postRepeatedly(path, limit);

        const response = await post(path);

        expect(response.status).toBe(429);
        expect(response.body).toEqual({
          statusCode: 429,
          message: 'Too many requests. Please try again later.',
        });
      },
    );

    it('sends Retry-After as whole seconds no longer than the window', async () => {
      await createApp();
      await postRepeatedly('/api/auth/login', LIMITS.login);

      const response = await post('/api/auth/login');

      const retryAfter = response.headers['retry-after'];
      expect(retryAfter).toMatch(/^\d+$/);
      expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
      expect(Number(retryAfter)).toBeLessThanOrEqual(WINDOW_MS / 1000);
    });

    it('does not forward limited requests to the auth-service', async () => {
      await createApp();
      await postRepeatedly('/api/auth/login', LIMITS.login + 3);

      expect(upstream.requests).toHaveLength(LIMITS.login);
    });

    it('GET /api/auth/oauth/google/start answers 429 after the limit', async () => {
      await createApp();
      await getRepeatedly(
        '/api/auth/oauth/google/start',
        LIMITS.oauthStart,
      );

      const response = await get('/api/auth/oauth/google/start');

      expect(response.status).toBe(429);
      expect(response.body).toEqual({
        statusCode: 429,
        message: 'Too many requests. Please try again later.',
      });
      expect(upstream.requests).toHaveLength(LIMITS.oauthStart);
    });

    it('keeps limiting while the client keeps retrying', async () => {
      await createApp();

      const statuses = await postRepeatedly('/api/auth/login', 10);

      expect(statuses.slice(0, LIMITS.login)).toEqual(
        Array(LIMITS.login).fill(200),
      );
      expect(statuses.slice(LIMITS.login)).toEqual(
        Array(10 - LIMITS.login).fill(429),
      );
    });

    it('does not leak or log the request body, tokens or cookies', async () => {
      await createApp();
      const spies = [
        vi.spyOn(Logger.prototype, 'log'),
        vi.spyOn(Logger.prototype, 'warn'),
        vi.spyOn(Logger.prototype, 'error'),
        vi.spyOn(Logger.prototype, 'debug'),
      ];
      const secret = {
        'Content-Type': 'application/json',
        Authorization: 'Bearer secret.access.token',
        Cookie: 'refresh_token=secret-refresh-token',
      };
      for (let i = 0; i <= LIMITS.login; i++) {
        await post('/api/auth/login', secret).send(
          '{"email":"a@b.c","password":"hunter2-secret"}',
        );
      }

      const response = await post('/api/auth/login', secret).send(
        '{"password":"hunter2-secret"}',
      );

      expect(response.status).toBe(429);
      const output = JSON.stringify([
        response.text,
        response.headers,
        ...spies.map((spy) => spy.mock.calls),
      ]);
      expect(output).not.toMatch(/hunter2|secret\.access|secret-refresh/);
    });
  });

  describe('separate limits per endpoint', () => {
    it('keeps login, register and refresh counters independent', async () => {
      await createApp();
      await postRepeatedly('/api/auth/login', LIMITS.login);
      expect((await post('/api/auth/login')).status).toBe(429);

      expect(
        await postRepeatedly('/api/auth/register', LIMITS.register),
      ).toEqual(Array(LIMITS.register).fill(200));
      expect((await post('/api/auth/register')).status).toBe(429);

      expect(await postRepeatedly('/api/auth/refresh', LIMITS.refresh)).toEqual(
        Array(LIMITS.refresh).fill(200),
      );
      expect((await post('/api/auth/refresh')).status).toBe(429);
    });

    it('applies each endpoint its own configured limit', async () => {
      await createApp();

      const login = await postRepeatedly('/api/auth/login', LIMITS.login + 1);
      const register = await postRepeatedly(
        '/api/auth/register',
        LIMITS.register + 1,
      );

      expect(login.filter((s) => s === 200)).toHaveLength(LIMITS.login);
      expect(register.filter((s) => s === 200)).toHaveLength(LIMITS.register);
    });
  });

  describe('logout and me stay available', () => {
    it('lets logout through after login and refresh are exhausted', async () => {
      await createApp();
      await postRepeatedly('/api/auth/login', LIMITS.login + 1);
      await postRepeatedly('/api/auth/refresh', LIMITS.refresh + 1);
      expect((await post('/api/auth/login')).status).toBe(429);
      expect((await post('/api/auth/refresh')).status).toBe(429);
      upstream.reset();

      const statuses = await postRepeatedly('/api/auth/logout', 25);

      expect(statuses).toEqual(Array(25).fill(200));
      expect(upstream.requests).toHaveLength(25);
    });

    it('does not count logout against the login or refresh limits', async () => {
      await createApp();
      await postRepeatedly('/api/auth/logout', 25);

      expect(await postRepeatedly('/api/auth/login', LIMITS.login)).toEqual(
        Array(LIMITS.login).fill(200),
      );
    });

    it('leaves GET /api/auth/me unlimited', async () => {
      await createApp();
      await postRepeatedly('/api/auth/login', LIMITS.login + 1);

      const statuses: number[] = [];
      for (let i = 0; i < 15; i++) {
        statuses.push((await http().get('/api/auth/me')).status);
      }

      expect(statuses).toEqual(Array(15).fill(200));
    });

    it('does not rate limit the rest of the gateway', async () => {
      await createApp();

      for (let i = 0; i < 15; i++) {
        expect((await http().get('/')).status).toBe(200);
      }
    });
  });

  describe('client identification without trusted proxies', () => {
    it('does not let rotating X-Forwarded-For values bypass the limit', async () => {
      await createApp();

      const statuses = await postRepeatedly(
        '/api/auth/login',
        LIMITS.login + 3,
        (i) => ({ 'X-Forwarded-For': `198.51.100.${i + 1}` }),
      );

      expect(statuses.filter((s) => s === 200)).toHaveLength(LIMITS.login);
      expect(statuses.slice(LIMITS.login)).toEqual([429, 429, 429]);
    });

    it('does not let X-Real-IP or Forwarded bypass the limit', async () => {
      await createApp();

      const statuses = await postRepeatedly(
        '/api/auth/login',
        LIMITS.login + 2,
        (i) => ({
          'X-Real-IP': `198.51.100.${i + 1}`,
          Forwarded: `for=198.51.100.${i + 50}`,
        }),
      );

      expect(statuses.slice(LIMITS.login)).toEqual([429, 429]);
    });

    it('does not let a spoofed header exhaust the limit of another address', async () => {
      await createApp();
      await postRepeatedly('/api/auth/login', LIMITS.login);

      // Same TCP peer, so still the same client regardless of the header.
      const response = await post('/api/auth/login', {
        'X-Forwarded-For': '203.0.113.99',
      });

      expect(response.status).toBe(429);
    });
  });

  describe('client identification behind a configured trusted proxy', () => {
    // supertest connects from loopback, which plays the reverse proxy here.
    const trustedProxies = ['127.0.0.1', '::1'];

    it('gives different client IPs independent limits', async () => {
      await createApp({ trustedProxies });
      const clientA = { 'X-Forwarded-For': '203.0.113.10' };
      const clientB = { 'X-Forwarded-For': '203.0.113.11' };
      await postRepeatedly('/api/auth/login', LIMITS.login, () => clientA);
      expect((await post('/api/auth/login', clientA)).status).toBe(429);

      const statuses = await postRepeatedly(
        '/api/auth/login',
        LIMITS.login,
        () => clientB,
      );

      expect(statuses).toEqual(Array(LIMITS.login).fill(200));
      expect((await post('/api/auth/login', clientB)).status).toBe(429);
    });

    it('limits the client the proxy reports, not what the client claims', async () => {
      await createApp({ trustedProxies });

      // The proxy appends the real client (203.0.113.10) after whatever the
      // client sent, so the leftmost values are attacker-controlled noise.
      const statuses = await postRepeatedly(
        '/api/auth/login',
        LIMITS.login + 2,
        (i) => ({ 'X-Forwarded-For': `198.51.100.${i + 1}, 203.0.113.10` }),
      );

      expect(statuses.slice(LIMITS.login)).toEqual([429, 429]);
    });

    it('still ignores X-Real-IP', async () => {
      await createApp({ trustedProxies });

      const statuses = await postRepeatedly(
        '/api/auth/login',
        LIMITS.login + 2,
        (i) => ({
          'X-Forwarded-For': '203.0.113.10',
          'X-Real-IP': `198.51.100.${i + 1}`,
        }),
      );

      expect(statuses.slice(LIMITS.login)).toEqual([429, 429]);
    });

    it('does not trust the header from a peer outside the trusted list', async () => {
      await createApp({ trustedProxies: ['192.0.2.1'] });

      const statuses = await postRepeatedly(
        '/api/auth/login',
        LIMITS.login + 2,
        (i) => ({ 'X-Forwarded-For': `198.51.100.${i + 1}` }),
      );

      expect(statuses.slice(LIMITS.login)).toEqual([429, 429]);
    });
  });

  describe('when the rate-limit store is unavailable', () => {
    const failingStorage = {
      increment: () =>
        Promise.reject(
          Object.assign(new Error('connect ECONNREFUSED redis://:s3cret@db'), {
            name: 'StoreDownError',
          }),
        ),
    };

    it('fails closed by default: 503 with Retry-After, nothing proxied', async () => {
      await createApp({ storage: failingStorage });

      const response = await post('/api/auth/login');

      expect(response.status).toBe(503);
      expect(response.headers['retry-after']).toMatch(/^\d+$/);
      expect(response.body).toEqual({
        statusCode: 503,
        error: 'Service Unavailable',
        message: 'Rate limiting is unavailable',
      });
      expect(upstream.requests).toHaveLength(0);
    });

    it('fails open when configured: requests are proxied', async () => {
      await createApp({ storage: failingStorage, storeFailureMode: 'open' });

      const statuses = await postRepeatedly(
        '/api/auth/login',
        LIMITS.login + 3,
      );

      expect(statuses).toEqual(Array(LIMITS.login + 3).fill(200));
      expect(upstream.requests).toHaveLength(LIMITS.login + 3);
    });

    it.each(['closed', 'open'] as const)(
      'keeps logout and me available when failing %s',
      async (storeFailureMode) => {
        await createApp({ storage: failingStorage, storeFailureMode });

        expect((await post('/api/auth/logout')).status).toBe(200);
        expect((await http().get('/api/auth/me')).status).toBe(200);
      },
    );

    it('logs only the failure class, never the error detail', async () => {
      await createApp({ storage: failingStorage });
      const error = vi.spyOn(Logger.prototype, 'error');

      await post('/api/auth/login');

      const logged = JSON.stringify(error.mock.calls);
      expect(logged).toContain('StoreDownError');
      expect(logged).not.toMatch(/s3cret|redis:|ECONNREFUSED/);
    });
  });
});
