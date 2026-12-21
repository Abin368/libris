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

const USER = '0192f5a0-0000-7000-8000-000000000001';
const OTHER = '0192f5a0-0000-7000-8000-000000000002';
const ACTIVITY = '0192f5a0-0000-7000-8000-0000000000a1';
const COMMENT = '0192f5a0-0000-7000-8000-0000000000c1';

/**
 * HTTP contract checks that run without the engagement migration: auth,
 * validation and the disabled-by-default feature flag. Persistence, privacy
 * and concurrency against PostgreSQL live in engagement.persistence.e2e-spec.
 */
describe('Activity engagement HTTP contract (e2e)', () => {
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

  it.each([
    ['get', '/social/feed/friends'],
    ['get', `/social/activities/${ACTIVITY}`],
    ['post', `/social/activities/${ACTIVITY}/like`],
    ['delete', `/social/activities/${ACTIVITY}/like`],
    ['get', `/social/activities/${ACTIVITY}/comments`],
    ['post', `/social/activities/${ACTIVITY}/comments`],
    ['patch', `/social/activities/${ACTIVITY}/comments/${COMMENT}`],
    ['delete', `/social/activities/${ACTIVITY}/comments/${COMMENT}`],
  ] as const)('rejects %s %s without a token', async (method, path) => {
    const response = await request(app.getHttpServer())[method](path);
    expect(response.status).toBe(401);
  });

  it('ignores a spoofed identity header without a bearer token', async () => {
    const response = await request(app.getHttpServer())
      .post(`/social/activities/${ACTIVITY}/like`)
      .set('x-user-id', USER);
    expect(response.status).toBe(401);
  });

  it('rejects a non-UUID activity id', async () => {
    const response = await request(app.getHttpServer())
      .post('/social/activities/not-a-uuid/like')
      .set('Authorization', bearer(USER));
    expect(response.status).toBe(400);
  });

  it('rejects a comment carrying a spoofed author id', async () => {
    const response = await request(app.getHttpServer())
      .post(`/social/activities/${ACTIVITY}/comments`)
      .set('Authorization', bearer(USER))
      .send({ body: 'hi', authorId: OTHER });
    expect(response.status).toBe(400);
  });

  it('rejects a blank comment', async () => {
    const response = await request(app.getHttpServer())
      .post(`/social/activities/${ACTIVITY}/comments`)
      .set('Authorization', bearer(USER))
      .send({ body: '   ' });
    expect(response.status).toBe(400);
  });

  it('rejects a malformed feed cursor', async () => {
    const response = await request(app.getHttpServer())
      .get('/social/feed/friends?cursor=nonsense')
      .set('Authorization', bearer(USER));
    expect(response.status).toBe(400);
  });

  it('answers 503 for engagement while the feature flag is off', async () => {
    const response = await request(app.getHttpServer())
      .post(`/social/activities/${ACTIVITY}/like`)
      .set('Authorization', bearer(USER));
    expect(response.status).toBe(503);
  });
});
