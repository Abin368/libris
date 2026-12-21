import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { e2eKeys } from './support/e2e-keys.js';
import { signTestToken } from './support/jwt-test-keys.js';

describe('Profile search auth (e2e)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires authentication', async () => {
    const response = await request(app.getHttpServer()).get(
      '/profiles/search?q=re',
    );
    expect(response.status).toBe(401);
  });

  it('does not leak identity from a spoofed header without a bearer token', async () => {
    const response = await request(app.getHttpServer())
      .get('/profiles/search?q=re')
      .set('x-user-id', '0192f5a0-0000-7000-8000-000000000001');
    expect(response.status).toBe(401);
  });

  it('rejects a query shorter than two characters', async () => {
    const userId = '0192f5a0-0000-7000-8000-000000000001';
    const response = await request(app.getHttpServer())
      .get('/profiles/search?q=a')
      .set(
        'Authorization',
        `Bearer ${signTestToken(e2eKeys.privateKey, { subject: userId })}`,
      );
    expect(response.status).toBe(400);
  });
});
