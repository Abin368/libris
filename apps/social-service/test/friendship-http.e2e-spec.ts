import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { PrismaClient } from './../src/generated/prisma/client.js';
import { e2eKeys } from './support/e2e-keys.js';
import { signTestToken } from './support/jwt-test-keys.js';

/**
 * HTTP contract checks that do not require the friendship migration.
 * Full friendship persistence e2e is deferred until the additive migration
 * is reviewed and applied by the project owner.
 */
describe('Friendship HTTP auth (e2e)', () => {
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

  const bearer = (userId: string) =>
    `Bearer ${signTestToken(e2eKeys.privateKey, { subject: userId })}`;

  it('rejects missing tokens on friendship routes', async () => {
    const response = await request(app.getHttpServer()).get(
      '/social/friend-requests/incoming',
    );
    expect(response.status).toBe(401);
  });

  it('rejects a spoofed identity header without a bearer token', async () => {
    const response = await request(app.getHttpServer())
      .post('/social/friend-requests')
      .set('x-user-id', '0192f5a0-0000-7000-8000-000000000001')
      .send({ userId: '0192f5a0-0000-7000-8000-000000000002' });
    expect(response.status).toBe(401);
  });

  it('rejects a self friend request from the JWT subject', async () => {
    const userId = '0192f5a0-0000-7000-8000-000000000001';
    const response = await request(app.getHttpServer())
      .post('/social/friend-requests')
      .set('Authorization', bearer(userId))
      .send({ userId });
    expect(response.status).toBe(400);
  });

  it('rejects a spoofed requesterId in the body', async () => {
    const userId = '0192f5a0-0000-7000-8000-000000000001';
    const response = await request(app.getHttpServer())
      .post('/social/friend-requests')
      .set('Authorization', bearer(userId))
      .send({
        userId: '0192f5a0-0000-7000-8000-000000000002',
        requesterId: '0192f5a0-0000-7000-8000-000000000099',
      });
    expect(response.status).toBe(400);
  });

  it('rejects self-block', async () => {
    const userId = '0192f5a0-0000-7000-8000-000000000001';
    const response = await request(app.getHttpServer())
      .post(`/social/blocks/${userId}`)
      .set('Authorization', bearer(userId));
    expect(response.status).toBe(400);
  });
});
