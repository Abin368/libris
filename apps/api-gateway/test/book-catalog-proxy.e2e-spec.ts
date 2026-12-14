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
import { BookCatalogProxySettings } from './../src/book-catalog-proxy/book-catalog-proxy.settings.js';
import { UserProxySettings } from './../src/user-proxy/user-proxy.settings.js';
import { MockUpstream, unusedBaseUrl } from './support/mock-upstream.js';

describe('Book catalog proxy (e2e)', () => {
  const bookUpstream = new MockUpstream();
  const authUpstream = new MockUpstream();
  const userUpstream = new MockUpstream();
  const apps: NestFastifyApplication[] = [];

  const createApp = async (bookSettings: {
    baseUrl: string;
    timeoutMs: number;
  }): Promise<NestFastifyApplication> => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AuthProxySettings)
      .useValue({ baseUrl: authUpstream.baseUrl, timeoutMs: 2000 })
      .overrideProvider(UserProxySettings)
      .useValue({ baseUrl: userUpstream.baseUrl, timeoutMs: 2000 })
      .overrideProvider(BookCatalogProxySettings)
      .useValue(bookSettings)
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
    await bookUpstream.start();
    await authUpstream.start();
    await userUpstream.start();
    app = await createApp({ baseUrl: bookUpstream.baseUrl, timeoutMs: 2000 });
  });

  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
    await bookUpstream.stop();
    await authUpstream.stop();
    await userUpstream.stop();
  });

  beforeEach(() => {
    for (const upstream of [bookUpstream, authUpstream, userUpstream]) {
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

  describe('routing', () => {
    it('forwards only explicit guest reads without requiring authorization', async () => {
      await http()
        .get('/api/books/guest/search')
        .query({ q: 'dune' })
        .expect(200);
      await http().get('/api/books/guest/discovery').expect(200);
      expect(bookUpstream.requests.map((r) => r.url)).toEqual([
        '/books/guest/search?q=dune',
        '/books/guest/discovery',
      ]);
      expect(bookUpstream.requests[0].headers.authorization).toBeUndefined();
      await http().post('/api/books/guest/search').expect(404);
      await http().get('/api/books/guest/admin').expect(404);
    });

    it('rate limits guest reads before forwarding to the provider service', async () => {
      const limited = await createApp({
        baseUrl: bookUpstream.baseUrl,
        timeoutMs: 2000,
      });
      for (let index = 0; index < 30; index++) {
        await request(limited.getHttpServer())
          .get('/api/books/guest/search?q=dune')
          .expect(200);
      }
      const response = await request(limited.getHttpServer())
        .get('/api/books/guest/search?q=dune')
        .expect(429);
      expect(response.headers['retry-after']).toBeDefined();
      expect(bookUpstream.requests).toHaveLength(30);
    });
    it('forwards GET /api/books/search with the query string', async () => {
      bookUpstream.respondWith((_req, res) => {
        res.setHeader('content-type', 'application/json');
        res.end('{"totalItems":0,"books":[]}');
      });

      const response = await http()
        .get('/api/books/search')
        .query({ q: 'dune', maxResults: 10 })
        .set('Authorization', 'Bearer a.b.c');

      expect(bookUpstream.requests).toHaveLength(1);
      expect(bookUpstream.requests[0].method).toBe('GET');
      expect(bookUpstream.requests[0].url).toBe(
        '/books/search?q=dune&maxResults=10',
      );
      expect(bookUpstream.requests[0].headers.authorization).toBe(
        'Bearer a.b.c',
      );
      expect(response.status).toBe(200);
      expect(response.text).toBe('{"totalItems":0,"books":[]}');
      expect(authUpstream.requests).toHaveLength(0);
      expect(userUpstream.requests).toHaveLength(0);
    });

    it('forwards GET /api/books/discovery', async () => {
      await http()
        .get('/api/books/discovery')
        .query({ genres: 'fantasy' })
        .set('Authorization', 'Bearer a.b.c');

      expect(bookUpstream.requests[0].url).toBe(
        '/books/discovery?genres=fantasy',
      );
    });

    it('forwards GET /api/books/:id', async () => {
      const id = '0192f5a0-0000-7000-8000-000000000001';
      await http().get(`/api/books/${id}`).set('Authorization', 'Bearer a.b.c');

      expect(bookUpstream.requests[0].url).toBe(`/books/${id}`);
    });

    it('forwards GET /api/books/provider/google-books/:volumeId', async () => {
      await http()
        .get('/api/books/provider/google-books/vol-1')
        .set('Authorization', 'Bearer a.b.c');

      expect(bookUpstream.requests[0].url).toBe(
        '/books/provider/google-books/vol-1',
      );
    });

    it('forwards POST /api/books/import/google-books/:volumeId', async () => {
      bookUpstream.respondWith((_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end('{"created":true,"book":{"id":"1"}}');
      });

      // No JSON body: import is keyed only by the path volume id.
      const response = await http()
        .post('/api/books/import/google-books/vol-1')
        .set('Authorization', 'Bearer a.b.c');

      expect(response.status).toBe(200);
      expect(bookUpstream.requests).toHaveLength(1);
      expect(bookUpstream.requests[0].method).toBe('POST');
      expect(bookUpstream.requests[0].url).toBe(
        '/books/import/google-books/vol-1',
      );
      expect(response.text).toBe('{"created":true,"book":{"id":"1"}}');
    });

    it('forwards POST /api/books/cover-reports', async () => {
      await http()
        .post('/api/books/cover-reports')
        .set('Authorization', 'Bearer a.b.c')
        .set('Content-Type', 'application/json')
        .send({
          bookId: '0192f5a0-0000-7000-8000-000000000001',
          issueType: 'MISSING',
        });

      expect(bookUpstream.requests[0].method).toBe('POST');
      expect(bookUpstream.requests[0].url).toBe('/books/cover-reports');
    });

    it('forwards GET /api/books/cover-reports/me', async () => {
      await http()
        .get('/api/books/cover-reports/me')
        .set('Authorization', 'Bearer a.b.c');

      expect(bookUpstream.requests[0].url).toBe('/books/cover-reports/me');
    });

    it('forwards GET /api/books/admin/cover-reports', async () => {
      await http()
        .get('/api/books/admin/cover-reports')
        .query({ status: 'PENDING' })
        .set('Authorization', 'Bearer a.b.c');

      expect(bookUpstream.requests[0].url).toBe(
        '/books/admin/cover-reports?status=PENDING',
      );
    });

    it('forwards POST /api/books/admin/cover-reports/:id/review', async () => {
      const id = '0192f5a0-0000-7000-8000-0000000000aa';
      await http()
        .post(`/api/books/admin/cover-reports/${id}/review`)
        .set('Authorization', 'Bearer a.b.c')
        .send({ decision: 'REJECT' });

      expect(bookUpstream.requests[0].method).toBe('POST');
      expect(bookUpstream.requests[0].url).toBe(
        `/books/admin/cover-reports/${id}/review`,
      );
    });

    it('forwards PUT /api/books/admin/books/:id/cover-override', async () => {
      const id = '0192f5a0-0000-7000-8000-000000000001';
      await http()
        .put(`/api/books/admin/books/${id}/cover-override`)
        .set('Authorization', 'Bearer a.b.c')
        .send({ coverOverrideUrl: null });

      expect(bookUpstream.requests[0].method).toBe('PUT');
      expect(bookUpstream.requests[0].url).toBe(
        `/books/admin/books/${id}/cover-override`,
      );
    });

    it.each([
      ['get', '/api/books'],
      ['get', '/api/books/'],
      ['post', '/api/books/search'],
      ['get', '/api/books/other/path'],
    ])('does not proxy %s %s', async (method, path) => {
      const req =
        method === 'get' ? http().get(path) : http().post(path).send({});
      const response = await req;
      expect(response.status).toBe(404);
      expect(bookUpstream.requests).toHaveLength(0);
    });
  });

  describe('errors', () => {
    it('returns upstream 404 bodies unchanged', async () => {
      bookUpstream.respondWith((_req, res) => {
        res.statusCode = 404;
        res.setHeader('content-type', 'application/json');
        res.end('{"statusCode":404,"message":"Book not found"}');
      });

      const response = await http()
        .get('/api/books/0192f5a0-0000-7000-8000-000000000099')
        .set('Authorization', 'Bearer a.b.c');

      expect(response.status).toBe(404);
      expect(response.text).toContain('Book not found');
    });

    it('answers 502 when the book catalog service is down', async () => {
      const downApp = await createApp({
        baseUrl: unusedBaseUrl(),
        timeoutMs: 200,
      });

      const response = await request(downApp.getHttpServer())
        .get('/api/books/search')
        .query({ q: 'dune' });

      expect(response.status).toBe(502);
      expect(response.body.message).toBe('Book catalog service is unavailable');
      expect(logged.join('\n')).toMatch(/upstream failed/);
    });
  });
});
