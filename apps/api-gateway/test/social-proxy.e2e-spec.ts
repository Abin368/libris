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

    await http()
      .get('/api/social/discovery/profiles')
      .query({ q: 're', limit: 10 })
      .set('Authorization', 'Bearer a.b.c')
      .set('Cookie', 'refresh_token=secret')
      .set('x-user-id', 'should-drop')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      '/social/discovery/profiles?q=re&limit=10',
    );
    expect(socialUpstream.requests.at(-1)?.headers.cookie).toBeUndefined();
    expect(socialUpstream.requests.at(-1)?.headers['x-user-id']).toBeUndefined();

    await http()
      .post('/api/social/friend-requests')
      .set('Authorization', 'Bearer a.b.c')
      .send({ userId })
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe('/social/friend-requests');

    await http()
      .get('/api/social/friend-requests/incoming')
      .query({ limit: 5 })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      '/social/friend-requests/incoming?limit=5',
    );

    await http()
      .post(`/api/social/friend-requests/${userId}/accept`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      `/social/friend-requests/${userId}/accept`,
    );

    await http()
      .delete(`/api/social/friends/${userId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      `/social/friends/${userId}`,
    );

    await http()
      .post(`/api/social/blocks/${userId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(`/social/blocks/${userId}`);

    await http()
      .get('/api/social/friend-requests/outgoing')
      .query({ limit: 5 })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      '/social/friend-requests/outgoing?limit=5',
    );

    await http()
      .post(`/api/social/friend-requests/${userId}/reject`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      `/social/friend-requests/${userId}/reject`,
    );

    await http()
      .delete(`/api/social/friend-requests/${userId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(
      `/social/friend-requests/${userId}`,
    );

    await http()
      .get('/api/social/friends')
      .query({ limit: 5 })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe('/social/friends?limit=5');

    await http()
      .get('/api/social/blocks')
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe('/social/blocks');

    await http()
      .delete(`/api/social/blocks/${userId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(socialUpstream.requests.at(-1)?.url).toBe(`/social/blocks/${userId}`);
  });

  it('forwards friend feed, activity detail, like and comment routes', async () => {
    const activityId = '22222222-2222-7222-8222-222222222222';
    const commentId = '33333333-3333-7333-8333-333333333333';
    const last = () => socialUpstream.requests.at(-1)!;

    await http()
      .get('/api/social/feed/friends')
      .query({ limit: 10, cursor: 'abc' })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(last().url).toBe('/social/feed/friends?limit=10&cursor=abc');

    await http()
      .get(`/api/social/activities/${activityId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(last().url).toBe(`/social/activities/${activityId}`);

    await http()
      .post(`/api/social/activities/${activityId}/like`)
      .set('Authorization', 'Bearer a.b.c')
      .set('x-user-id', 'should-drop')
      .expect(200);
    expect(last()).toMatchObject({
      method: 'POST',
      url: `/social/activities/${activityId}/like`,
    });
    expect(last().headers['x-user-id']).toBeUndefined();
    expect(last().headers.authorization).toBe('Bearer a.b.c');

    await http()
      .delete(`/api/social/activities/${activityId}/like`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(last()).toMatchObject({
      method: 'DELETE',
      url: `/social/activities/${activityId}/like`,
    });

    await http()
      .get(`/api/social/activities/${activityId}/comments`)
      .query({ limit: 5 })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(last().url).toBe(`/social/activities/${activityId}/comments?limit=5`);

    await http()
      .post(`/api/social/activities/${activityId}/comments`)
      .set('Authorization', 'Bearer a.b.c')
      .send({ body: 'Lovely' })
      .expect(200);
    expect(last()).toMatchObject({
      method: 'POST',
      url: `/social/activities/${activityId}/comments`,
      body: JSON.stringify({ body: 'Lovely' }),
    });

    await http()
      .patch(`/api/social/activities/${activityId}/comments/${commentId}`)
      .set('Authorization', 'Bearer a.b.c')
      .send({ body: 'Edited' })
      .expect(200);
    expect(last()).toMatchObject({
      method: 'PATCH',
      url: `/social/activities/${activityId}/comments/${commentId}`,
      body: JSON.stringify({ body: 'Edited' }),
    });

    await http()
      .delete(`/api/social/activities/${activityId}/comments/${commentId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(last()).toMatchObject({
      method: 'DELETE',
      url: `/social/activities/${activityId}/comments/${commentId}`,
    });
  });

  it('does not proxy unlisted activity sub-routes', async () => {
    await http()
      .get('/api/social/activities/abc/likes')
      .set('Authorization', 'Bearer a.b.c')
      .expect(404);
    await http()
      .put('/api/social/activities/abc/like')
      .set('Authorization', 'Bearer a.b.c')
      .expect(404);
  });

  it('does not proxy unknown social paths', async () => {
    await http()
      .get('/api/social/not-a-real-route')
      .set('Authorization', 'Bearer a.b.c')
      .expect(404);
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