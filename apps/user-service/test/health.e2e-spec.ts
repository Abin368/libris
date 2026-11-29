import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

// Requires the local PostgreSQL container and the init_user_schema migration.
describe('Application startup and GET /health (e2e)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    app.enableShutdownHooks();
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers without authentication', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect('Content-Type', /application\/json/);

    expect(response.body).toEqual({ status: 'ok', service: 'user-service' });
  });

  it('does not expose configuration or infrastructure details', async () => {
    const response = await request(app.getHttpServer()).get('/health');

    const body = JSON.stringify(response.body);
    expect(body).not.toMatch(/postgres|password|localhost|user_db/i);
    expect(Object.keys(response.body)).toEqual(['status', 'service']);
  });

  it('has no unexpected routes (no profile endpoints yet)', async () => {
    await request(app.getHttpServer()).get('/').expect(404);
    await request(app.getHttpServer()).get('/users').expect(404);
    await request(app.getHttpServer()).get('/profiles').expect(404);
  });
});

describe('Application shutdown (e2e)', () => {
  it('disconnects Prisma when the application closes', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    const disconnect = vi.spyOn(app.get(PrismaService), '$disconnect');

    await app.close();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
