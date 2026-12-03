import { Logger } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { appOptions } from './../src/app.setup.js';
import { SocialProxySettings } from './../src/social-proxy/social-proxy.settings.js';
import { MockUpstream, unusedBaseUrl } from './support/mock-upstream.js';

describe('Social proxy (e2e)', () => {
  const socialUpstream = new MockUpstream();
  const apps: NestFastifyApplication[] = [];

  const createApp = async (settings: {
    baseUrl: string;
    timeoutMs: number;
  }): Promise<NestFastifyApplication> => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SocialProxySettings)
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
    await socialUpstream.start();
    app = await createApp({
      baseUrl: socialUpstream.baseUrl,
      timeoutMs: 2000,
    });
  });

  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
    await socialUpstream.stop();
  });

  beforeEach(() => {
    socialUpstream.reset();
    socialUpstream.respondWith((_req, res) => {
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

  it('forwards follow, feed and activity routes', async () => {
    const userId = '11111111-1111-7111-8111-111111111111';

    await http()
      .post(`/api/social/follow/${userId}`)
      .set('Authorization', 'Bearer a.b.c')
      .set('Cookie', 'refresh_token=secret')
      .set('x-user-id', 'should-drop')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      `/social/follow/${userId}`,
    );
    expect(socialUpstream.requests.at(-1)?.headers.cookie).toBeUndefined();

    await http()
      .delete(`/api/social/follow/${userId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      `/social/follow/${userId}`,
    );

    await http()
      .get(`/api/social/followers/${userId}`)
      .query({ limit: 5 })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      `/social/followers/${userId}?limit=5`,
    );

    await http()
      .get(`/api/social/following/${userId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      `/social/following/${userId}`,
    );

    await http()
      .get('/api/social/follow/me')
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe('/social/follow/me');

    await http()
      .get('/api/social/follow/me/counts')
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      '/social/follow/me/counts',
    );

    await http()
      .get('/api/social/feed')
      .query({ cursor: 'abc' })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      '/social/feed?cursor=abc',
    );

    await http()
      .get(`/api/social/users/${userId}/activities`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      `/social/users/${userId}/activities`,
    );
  });

  it('maps upstream timeout to 504 and unreachable host to 502', async () => {
    const timeoutApp = await createApp({
      baseUrl: socialUpstream.baseUrl,
      timeoutMs: 50,
    });
    socialUpstream.respondWith(() => {
      // Never answer — wait for the gateway AbortSignal timeout.
    });

    const timeoutResponse = await request(timeoutApp.getHttpServer())
      .get('/api/social/feed')
      .set('Authorization', 'Bearer a.b.c');
    expect(timeoutResponse.status).toBe(504);
    expect(logged.some((line) => line.includes('timed out'))).toBe(true);

    const downUrl = await unusedBaseUrl();
    const downApp = await createApp({ baseUrl: downUrl, timeoutMs: 2000 });
    const downResponse = await request(downApp.getHttpServer())
      .get('/api/social/feed')
      .set('Authorization', 'Bearer a.b.c');
    expect(downResponse.status).toBe(502);
  });
});