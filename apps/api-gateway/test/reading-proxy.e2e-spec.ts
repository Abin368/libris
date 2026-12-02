import { Logger } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { appOptions } from './../src/app.setup.js';
import { ReadingProxySettings } from './../src/reading-proxy/reading-proxy.settings.js';
import { MockUpstream, unusedBaseUrl } from './support/mock-upstream.js';

describe('Reading proxy (e2e)', () => {
  const readingUpstream = new MockUpstream();
  const apps: NestFastifyApplication[] = [];

  const createApp = async (settings: {
    baseUrl: string;
    timeoutMs: number;
  }): Promise<NestFastifyApplication> => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ReadingProxySettings)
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
    await readingUpstream.start();
    app = await createApp({
      baseUrl: readingUpstream.baseUrl,
      timeoutMs: 2000,
    });
  });

  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
    await readingUpstream.stop();
  });

  beforeEach(() => {
    readingUpstream.reset();
    readingUpstream.respondWith((_req, res) => {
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

  it('forwards POST /api/library with body and authorization', async () => {
    readingUpstream.respondWith((_req, res) => {
      res.statusCode = 201;
      res.setHeader('content-type', 'application/json');
      res.end('{"id":"entry-1"}');
    });

    const response = await http()
      .post('/api/library')
      .set('Authorization', 'Bearer a.b.c')
      .set('Cookie', 'refresh_token=secret')
      .set('x-user-id', 'should-drop')
      .send({ bookId: '11111111-1111-7111-8111-111111111111' });

    expect(response.status).toBe(201);
    expect(response.text).toBe('{"id":"entry-1"}');
    expect(readingUpstream.requests).toHaveLength(1);
    expect(readingUpstream.requests[0].method).toBe('POST');
    expect(readingUpstream.requests[0].url).toBe('/library');
    expect(readingUpstream.requests[0].headers.authorization).toBe(
      'Bearer a.b.c',
    );
    expect(readingUpstream.requests[0].headers.cookie).toBeUndefined();
    expect(readingUpstream.requests[0].headers['x-user-id']).toBeUndefined();
    expect(readingUpstream.requests[0].body).toContain('bookId');
  });

  it('forwards GET /api/library query strings and counts', async () => {
    await http()
      .get('/api/library')
      .query({ status: 'READ', limit: 5, offset: 10 })
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);

    expect(readingUpstream.requests[0].url).toBe(
      '/library?status=READ&limit=5&offset=10',
    );

    readingUpstream.reset();
    await http()
      .get('/api/library/counts')
      .set('Authorization', 'Bearer a.b.c')
      .expect(200);
    expect(readingUpstream.requests[0].url).toBe('/library/counts');
  });

  it('forwards status, progress and delete routes', async () => {
    const id = '22222222-2222-7222-8222-222222222222';

    await http()
      .patch(`/api/library/${id}/status`)
      .set('Authorization', 'Bearer a.b.c')
      .send({ status: 'CURRENTLY_READING' })
      .expect(200);
    expect(readingUpstream.requests.at(-1)?.url).toBe(
      `/library/${id}/status`,
    );

    await http()
      .patch(`/api/library/${id}/progress`)
      .set('Authorization', 'Bearer a.b.c')
      .send({ currentPage: 12 })
      .expect(200);
    expect(readingUpstream.requests.at(-1)?.url).toBe(
      `/library/${id}/progress`,
    );

    readingUpstream.respondWith((_req, res) => {
      res.statusCode = 204;
      res.end();
    });
    await http()
      .delete(`/api/library/${id}`)
      .set('Authorization', 'Bearer a.b.c')
      .expect(204);
    expect(readingUpstream.requests.at(-1)?.url).toBe(`/library/${id}`);
  });

  it('maps upstream timeout to 504 and unreachable host to 502', async () => {
    const timeoutApp = await createApp({
      baseUrl: readingUpstream.baseUrl,
      timeoutMs: 50,
    });
    readingUpstream.respondWith(() => {
      // Never answer — wait for the gateway AbortSignal timeout.
    });

    const timeoutResponse = await request(timeoutApp.getHttpServer())
      .get('/api/library')
      .set('Authorization', 'Bearer a.b.c');
    expect(timeoutResponse.status).toBe(504);
    expect(logged.some((line) => line.includes('timed out'))).toBe(true);

    const downUrl = await unusedBaseUrl();
    const downApp = await createApp({ baseUrl: downUrl, timeoutMs: 2000 });
    const downResponse = await request(downApp.getHttpServer())
      .get('/api/library')
      .set('Authorization', 'Bearer a.b.c');
    expect(downResponse.status).toBe(502);
  });
});
