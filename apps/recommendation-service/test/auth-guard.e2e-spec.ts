import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { PrismaClient } from './../src/generated/prisma/client.js';

describe('Auth guard (e2e)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated recommendation requests', async () => {
    await request(app.getHttpServer())
      .get('/recommendations/for-me')
      .expect(401);
  });

  it('rejects a tampered token', async () => {
    await request(app.getHttpServer())
      .get('/recommendations/for-me')
      .set('Authorization', 'Bearer not-a-valid-jwt')
      .expect(401);
  });
});