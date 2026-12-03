import { Logger } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { appOptions } from './../src/app.setup.js';
import { RecommendationProxySettings } from './../src/recommendation-proxy/recommendation-proxy.settings.js';
import { MockUpstream, unusedBaseUrl } from './support/mock-upstream.js';

describe('Recommendation proxy (e2e)', () => {
  const recommendationUpstream = new MockUpstream();
  const apps: NestFastifyApplication[] = [];

  const createApp = async (settings: {
    baseUrl: string;
    timeoutMs: number;
  }): Promise<NestFastifyApplication> => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RecommendationProxySettings)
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
  let logged: string[];

  beforeAll(async () => {
    await recommendationUpstream.start();
    app = await createApp({
      baseUrl: recommendationUpstream.baseUrl,
      timeoutMs: 2000,
    });
  });

  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
    await recommendationUpstream.stop();
  });

  beforeEach(() => {
    recommendationUpstream.reset();
    recommendationUpstream.respondWith((_req, res) => {
      res.statusCode = 200;
      res.end();
    });
    logged = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((message) => {
      logged.push(String(message));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const http = () => request(app.getHttpServer());

  it('forwards recommendation routes with allowlisted headers only', async () => {
    const bookId = '11111111-1111-7111-8111-111111111111';

    await http()
      .get('/api/recommendations/for-me')
      .query({ limit: 5 })
      .set('Authorization', 'Bearer a.b.c')
      .set('Cookie', 'refresh_token=secret')
      .set('x-user-id', 'should-drop')
      .expect(200);
    expect(recommendationUpstream.requests.at(-1)?.url).toBe(
      '/recommendations/for-me?limit=5',
    );
    expect(recommendationUpstream.requests.at(-1)?.headers.cookie).toBeUndefined();
    expect(
      recommendationUpstream.requests.at(-1)?.headers['x-user-id'],
    ).toBeUndefined();
    expect(recommendationUpstream.requests.at(-1)?.headers.authorization).toBe(
      'Bearer a.b.c',
    );

    await http()
      .get('/api/recommendations/popular')
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(recommendationUpstream.requests.at(-1)?.url).toBe(
      '/recommendations/popular',
    );

    await http()
      .get('/api/recommendations/discover')
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(recommendationUpstream.requests.at(-1)?.url).toBe(
      '/recommendations/discover',
    );

    await http()
      .get(`/api/recommendations/similar/${bookId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(recommendationUpstream.requests.at(-1)?.url).toBe(
      `/recommendations/similar/${bookId}`,
    );

    await http()
      .post('/api/recommendations/refresh')
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(recommendationUpstream.requests.at(-1)?.url).toBe(
      '/recommendations/refresh',
    );
  });

  it('answers 504 when the recommendation service times out', async () => {
    recommendationUpstream.respondWith((_req, _res) => {
      // Never end — wait for gateway AbortSignal.timeout.
    });

    const timedOutApp = await createApp({
      baseUrl: recommendationUpstream.baseUrl,
      timeoutMs: 50,
    });

    await request(timedOutApp.getHttpServer())
      .get('/api/recommendations/for-me')
      .set('Authorization', 'Bearer a.b.c')
      .expect(504);

    expect(logged.some((line) => line.includes('timed out'))).toBe(true);
  });

  it('answers 502 when the recommendation service is unreachable', async () => {
    const unreachableApp = await createApp({
      baseUrl: unusedBaseUrl(),
      timeoutMs: 200,
    });

    await request(unreachableApp.getHttpServer())
      .get('/api/recommendations/for-me')
      .set('Authorization', 'Bearer a.b.c')
      .expect(502);

    expect(logged.some((line) => line.includes('failed'))).toBe(true);
  });
});
