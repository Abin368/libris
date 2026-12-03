import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { PrismaClient } from './../src/generated/prisma/client.js';
import { ReviewsService } from './../src/reviews/reviews.service.js';
import { e2eKeys } from './support/e2e-keys.js';
import { signTestToken } from './support/jwt-test-keys.js';

describe('Access token guard (e2e)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ReviewsService)
      .useValue({
        getMine: vi.fn().mockResolvedValue(null),
      })
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects missing tokens on review routes', async () => {
    await request(app.getHttpServer()).get('/reviews/me').expect(401);
  });

  it('accepts a valid ES256 access token', async () => {
    await request(app.getHttpServer())
      .get('/reviews/me')
      .set('Authorization', `Bearer ${signTestToken(e2eKeys.privateKey)}`)
      .expect(200);
  });
});
