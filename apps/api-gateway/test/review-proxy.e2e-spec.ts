import { Logger } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { appOptions } from './../src/app.setup.js';
import { ReviewProxySettings } from './../src/review-proxy/review-proxy.settings.js';
import { MockUpstream, unusedBaseUrl } from './support/mock-upstream.js';

describe('Review proxy (e2e)', () => {
  const reviewUpstream = new MockUpstream();
  const apps: NestFastifyApplication[] = [];

  const createApp = async (settings: {
    baseUrl: string;
    timeoutMs: number;
  }): Promise<NestFastifyApplication> => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ReviewProxySettings)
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
    await reviewUpstream.start();
    app = await createApp({
      baseUrl: reviewUpstream.baseUrl,
      timeoutMs: 2000,
    });
  });

  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
    await reviewUpstream.stop();
  });

  beforeEach(() => {
    reviewUpstream.reset();
    reviewUpstream.respondWith((_req, res) => {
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

  it('forwards POST /api/reviews with body and authorization', async () => {
    reviewUpstream.respondWith((_req, res) => {
      res.statusCode = 201;
      res.setHeader('content-type', 'application/json');
      res.end('{"id":"review-1"}');
    });

    const response = await http()
      .post('/api/reviews')
      .set('Authorization', 'Bearer a.b.c')
      .set('Cookie', 'refresh_token=secret')
      .set('x-user-id', 'should-drop')
      .send({
        bookId: '11111111-1111-7111-8111-111111111111',
        rating: 5,
      });

    expect(response.status).toBe(201);
    expect(response.text).toBe('{"id":"review-1"}');
    expect(reviewUpstream.requests).toHaveLength(1);
    expect(reviewUpstream.requests[0].method).toBe('POST');
    expect(reviewUpstream.requests[0].url).toBe('/reviews');
    expect(reviewUpstream.requests[0].headers.authorization).toBe(
      'Bearer a.b.c',
    );
    expect(reviewUpstream.requests[0].headers.cookie).toBeUndefined();
    expect(reviewUpstream.requests[0].headers['x-user-id']).toBeUndefined();
    expect(reviewUpstream.requests[0].body).toContain('bookId');
  });

  it('forwards me, book list, summary and mutation routes', async () => {
    const bookId = '11111111-1111-7111-8111-111111111111';
    const reviewId = '22222222-2222-7222-8222-222222222222';

    await http()
      .get('/api/reviews/me')
      .query({ bookId })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(reviewUpstream.requests.at(-1)?.url).toBe(
      `/reviews/me?bookId=${bookId}`,
    );

    await http()
      .get(`/api/reviews/books/${bookId}`)
      .query({ limit: 5, offset: 10 })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(reviewUpstream.requests.at(-1)?.url).toBe(
      `/reviews/books/${bookId}?limit=5&offset=10`,
    );

    await http()
      .get(`/api/reviews/books/${bookId}/summary`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(reviewUpstream.requests.at(-1)?.url).toBe(
      `/reviews/books/${bookId}/summary`,
    );

    await http()
      .patch(`/api/reviews/${reviewId}`)
      .set('Authorization', 'Bearer a.b.c')
      .send({ rating: 4 })
      .expect(200);
    expect(reviewUpstream.requests.at(-1)?.url).toBe(`/reviews/${reviewId}`);

    reviewUpstream.respondWith((_req, res) => {
      res.statusCode = 204;
      res.end();
    });
    await http()
      .delete(`/api/reviews/${reviewId}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(204);
    expect(reviewUpstream.requests.at(-1)?.url).toBe(`/reviews/${reviewId}`);
  });

  it('maps upstream timeout to 504 and unreachable host to 502', async () => {
    const timeoutApp = await createApp({
      baseUrl: reviewUpstream.baseUrl,
      timeoutMs: 50,
    });
    reviewUpstream.respondWith(() => {
      // Never answer — wait for the gateway AbortSignal timeout.
    });

    const timeoutResponse = await request(timeoutApp.getHttpServer())
      .get('/api/reviews/me')
      .set('Authorization', 'Bearer a.b.c');
    expect(timeoutResponse.status).toBe(504);
    expect(logged.some((line) => line.includes('timed out'))).toBe(true);

    const downUrl = await unusedBaseUrl();
    const downApp = await createApp({ baseUrl: downUrl, timeoutMs: 2000 });
    const downResponse = await request(downApp.getHttpServer())
      .get('/api/reviews/me')
      .set('Authorization', 'Bearer a.b.c');
    expect(downResponse.status).toBe(502);
  });
});
