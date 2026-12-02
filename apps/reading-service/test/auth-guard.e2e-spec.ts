import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { PrismaClient } from './../src/generated/prisma/client.js';
import { e2eKeys } from './support/e2e-keys.js';
import { signTestToken, unsignedToken } from './support/jwt-test-keys.js';

describe('Access token guard (e2e)', () => {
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
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('rejects missing, unsigned and wrong-issuer tokens on /library', async () => {
    await http().get('/library').expect(401);

    await http()
      .get('/library')
      .set('Authorization', `Bearer ${unsignedToken()}`)
      .expect(401);

    await http()
      .get('/library')
      .set(
        'Authorization',
        `Bearer ${signTestToken(e2eKeys.privateKey, {
          issuer: 'someone-else',
        })}`,
      )
      .expect(401);
  });
});
