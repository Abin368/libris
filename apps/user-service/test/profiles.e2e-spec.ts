import { randomUUID } from 'node:crypto';

import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { e2eKeys } from './support/e2e-keys.js';
import { generateTestKeyPair, signTestToken } from './support/jwt-test-keys.js';

// Requires the local PostgreSQL container and the init_user_schema migration.
// Every user ID is a fresh random UUID; only those exact rows are deleted.
describe('Profiles (e2e)', () => {
  const REJECTION = {
    statusCode: 401,
    error: 'Unauthorized',
    message: 'Invalid or missing access token',
  };
  const PROFILE_KEYS = [
    'avatarUrl',
    'bio',
    'createdAt',
    'displayName',
    'id',
    'updatedAt',
  ];

  let app: NestFastifyApplication;
  let prisma: PrismaService;
  const createdIds: string[] = [];

  const newUserId = () => {
    const id = randomUUID();
    createdIds.push(id);
    return id;
  };
  const bearer = (userId: string) =>
    `Bearer ${signTestToken(e2eKeys.privateKey, { subject: userId })}`;

  const http = () => request(app.getHttpServer());
  const getMe = (userId: string) =>
    http().get('/profiles/me').set('Authorization', bearer(userId));
  const patchMe = (userId: string, body: unknown) =>
    http()
      .patch('/profiles/me')
      .set('Authorization', bearer(userId))
      .send(body as object);
  const rowCount = (id: string) => prisma.userProfile.count({ where: { id } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.userProfile.deleteMany({ where: { id: { in: createdIds } } });
    await app.close();
  });

  describe('authentication', () => {
    it('GET without a token returns 401', async () => {
      const response = await http().get('/profiles/me');

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('PATCH without a token returns 401 and creates nothing', async () => {
      const response = await http()
        .patch('/profiles/me')
        .send({ displayName: 'Nobody' });

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('GET with an invalid token returns 401', async () => {
      const response = await http()
        .get('/profiles/me')
        .set('Authorization', 'Bearer not-a-jwt');

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects a token signed with another key, creating no profile', async () => {
      const userId = newUserId();
      const forged = signTestToken(generateTestKeyPair().privateKey, {
        subject: userId,
      });

      const response = await http()
        .get('/profiles/me')
        .set('Authorization', `Bearer ${forged}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
      expect(await rowCount(userId)).toBe(0);
    });

    it('PATCH with an invalid token returns 401', async () => {
      const response = await http()
        .patch('/profiles/me')
        .set('Authorization', 'Bearer not-a-jwt')
        .send({ displayName: 'Nobody' });

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });
  });

  describe('GET /profiles/me', () => {
    it('creates an empty profile on the first request and returns it', async () => {
      const userId = newUserId();
      expect(await rowCount(userId)).toBe(0);

      const response = await getMe(userId);

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(Object.keys(response.body).sort()).toEqual(PROFILE_KEYS);
      expect(response.body).toMatchObject({
        id: userId,
        displayName: null,
        bio: null,
        avatarUrl: null,
      });
      expect(new Date(response.body.createdAt).toISOString()).toBe(
        response.body.createdAt,
      );
      expect(new Date(response.body.updatedAt).toISOString()).toBe(
        response.body.updatedAt,
      );
      expect(await rowCount(userId)).toBe(1);
    });

    it('returns the same profile on the second request', async () => {
      const userId = newUserId();

      const first = await getMe(userId);
      const second = await getMe(userId);

      expect(second.status).toBe(200);
      expect(second.body).toEqual(first.body);
      expect(await rowCount(userId)).toBe(1);
    });

    it('returns an existing profile created outside the API', async () => {
      const userId = newUserId();
      await prisma.userProfile.create({
        data: { id: userId, displayName: 'Preexisting', bio: 'Bio' },
      });

      const response = await getMe(userId);

      expect(response.body).toMatchObject({
        id: userId,
        displayName: 'Preexisting',
        bio: 'Bio',
        avatarUrl: null,
      });
    });

    it('creates exactly one profile for simultaneous first requests', async () => {
      const userId = newUserId();

      const responses = await Promise.all(
        Array.from({ length: 10 }, () => getMe(userId)),
      );

      for (const response of responses) {
        expect(response.status).toBe(200);
        expect(response.body).toEqual(responses[0].body);
      }
      expect(await rowCount(userId)).toBe(1);
    });

    it('does not use an id from the path', async () => {
      const response = await http()
        .get(`/profiles/${randomUUID()}`)
        .set('Authorization', bearer(newUserId()));

      expect(response.status).toBe(404);
    });
  });

  describe('PATCH /profiles/me', () => {
    it('updates the profile and returns it', async () => {
      const userId = newUserId();
      await getMe(userId);

      const response = await patchMe(userId, {
        displayName: '  Reader One  ',
        bio: 'I like books.',
        avatarUrl: 'https://cdn.example.com/avatars/1.png',
      });

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(Object.keys(response.body).sort()).toEqual(PROFILE_KEYS);
      expect(response.body).toMatchObject({
        id: userId,
        displayName: 'Reader One',
        bio: 'I like books.',
        avatarUrl: 'https://cdn.example.com/avatars/1.png',
      });
      expect((await getMe(userId)).body).toEqual(response.body);
    });

    it('creates the profile when it does not exist yet', async () => {
      const userId = newUserId();
      expect(await rowCount(userId)).toBe(0);

      const response = await patchMe(userId, { displayName: 'First Name' });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id: userId,
        displayName: 'First Name',
        bio: null,
        avatarUrl: null,
      });
      expect(await rowCount(userId)).toBe(1);
    });

    it('preserves fields that are omitted and advances updatedAt', async () => {
      const userId = newUserId();
      const created = await patchMe(userId, {
        displayName: 'Keep Me',
        bio: 'Keep me too',
        avatarUrl: 'https://example.com/keep.png',
      });
      await new Promise((resolve) => setTimeout(resolve, 15));

      const response = await patchMe(userId, { bio: 'Changed' });

      expect(response.body).toMatchObject({
        displayName: 'Keep Me',
        bio: 'Changed',
        avatarUrl: 'https://example.com/keep.png',
        createdAt: created.body.createdAt,
      });
      expect(new Date(response.body.updatedAt).getTime()).toBeGreaterThan(
        new Date(created.body.updatedAt).getTime(),
      );
    });

    it('leaves updatedAt alone on a plain GET of an existing profile', async () => {
      const userId = newUserId();
      const created = await patchMe(userId, { displayName: 'Stable' });
      await new Promise((resolve) => setTimeout(resolve, 15));

      const response = await getMe(userId);

      expect(response.body.updatedAt).toBe(created.body.updatedAt);
    });

    it('clears bio and avatarUrl with null but never displayName', async () => {
      const userId = newUserId();
      await patchMe(userId, {
        displayName: 'Reader',
        bio: 'Bio',
        avatarUrl: 'https://example.com/a.png',
      });

      const cleared = await patchMe(userId, { bio: null, avatarUrl: null });
      const blankName = await patchMe(userId, { displayName: null });

      expect(cleared.status).toBe(200);
      expect(cleared.body).toMatchObject({
        displayName: 'Reader',
        bio: null,
        avatarUrl: null,
      });
      expect(blankName.status).toBe(400);
    });

    it('accepts boundary lengths', async () => {
      const userId = newUserId();

      const response = await patchMe(userId, {
        displayName: 'n'.repeat(100),
        bio: 'b'.repeat(500),
        avatarUrl: `https://example.com/${'a'.repeat(2048 - 'https://example.com/'.length)}`,
      });

      expect(response.status).toBe(200);
      expect(response.body.displayName).toHaveLength(100);
      expect(response.body.bio).toHaveLength(500);
      expect(response.body.avatarUrl).toHaveLength(2048);
    });

    describe('validation (400)', () => {
      const cases: [string, unknown][] = [
        ['an empty object', {}],
        ['a blank display name', { displayName: '   ' }],
        ['an empty display name', { displayName: '' }],
        ['a null display name', { displayName: null }],
        ['a too long display name', { displayName: 'a'.repeat(101) }],
        ['a non-string display name', { displayName: 42 }],
        ['a too long bio', { bio: 'a'.repeat(501) }],
        ['a non-string bio', { bio: { a: 1 } }],
        ['an invalid avatar URL', { avatarUrl: 'not a url' }],
        ['a javascript: avatar URL', { avatarUrl: 'javascript:alert(1)' }],
        ['a data: avatar URL', { avatarUrl: 'data:text/html;base64,AAAA' }],
        ['an ftp: avatar URL', { avatarUrl: 'ftp://example.com/a.png' }],
        [
          'a too long avatar URL',
          { avatarUrl: `https://example.com/${'a'.repeat(2048)}` },
        ],
        ['an unknown property', { displayName: 'Reader', role: 'admin' }],
        ['an id', { id: randomUUID() }],
        ['an id next to valid fields', { id: randomUUID(), bio: 'x' }],
        ['createdAt', { createdAt: '2020-01-01T00:00:00.000Z' }],
        ['updatedAt', { updatedAt: '2020-01-01T00:00:00.000Z' }],
        ['a userId', { userId: randomUUID(), bio: 'x' }],
        ['a JSON array body', [{ displayName: 'Reader' }]],
        ['a JSON null body', null],
      ];

      it.each(cases)(
        'rejects %s without changing the profile',
        async (_n, body) => {
          const userId = newUserId();
          const before = (await patchMe(userId, { displayName: 'Original' }))
            .body;

          const response = await patchMe(userId, body);

          expect(response.status).toBe(400);
          expect(response.body.statusCode).toBe(400);
          expect(response.body.error).toBe('Bad Request');
          expect((await getMe(userId)).body).toEqual(before);
        },
      );

      it('rejects an invalid body for a user without a profile, creating none', async () => {
        const userId = newUserId();

        const response = await patchMe(userId, { displayName: '' });

        expect(response.status).toBe(400);
        expect(await rowCount(userId)).toBe(0);
      });

      it('rejects a malformed JSON body', async () => {
        const response = await http()
          .patch('/profiles/me')
          .set('Authorization', bearer(newUserId()))
          .set('Content-Type', 'application/json')
          .send('{"displayName": ');

        expect(response.status).toBe(400);
      });

      it('does not echo submitted values or leak internals', async () => {
        const bio = 'private-bio-text-'.repeat(40);

        const response = await patchMe(newUserId(), {
          bio,
          avatarUrl: 'javascript:secret-payload',
          extra: true,
        });

        expect(response.status).toBe(400);
        expect(response.text).not.toContain('private-bio-text');
        expect(response.text).not.toContain('secret-payload');
        expect(response.text).not.toMatch(/stack|prisma|node_modules/i);
      });
    });
  });

  describe('identity and isolation', () => {
    it('keeps two authenticated users separate', async () => {
      const alice = newUserId();
      const bob = newUserId();

      await patchMe(alice, { displayName: 'Alice', bio: 'Alice bio' });
      await patchMe(bob, { displayName: 'Bob' });
      const aliceView = await getMe(alice);
      const bobView = await getMe(bob);

      expect(aliceView.body).toMatchObject({
        id: alice,
        displayName: 'Alice',
        bio: 'Alice bio',
      });
      expect(bobView.body).toMatchObject({
        id: bob,
        displayName: 'Bob',
        bio: null,
      });

      await patchMe(bob, { displayName: 'Bob Again', bio: null });
      expect((await getMe(alice)).body).toEqual(aliceView.body);
    });

    it('ignores query parameters and spoofed identity headers on GET', async () => {
      const real = newUserId();
      const victim = newUserId();
      await patchMe(victim, { displayName: 'Victim' });

      const response = await http()
        .get('/profiles/me')
        .query({ id: victim, userId: victim, sub: victim })
        .set('Authorization', bearer(real))
        .set('x-user-id', victim)
        .set('x-forwarded-user', victim);

      expect(response.status).toBe(200);
      expect(response.body.id).toBe(real);
      expect(response.body.displayName).toBeNull();
    });

    it('ignores query parameters and spoofed identity headers on PATCH', async () => {
      const real = newUserId();
      const victim = newUserId();
      await patchMe(victim, { displayName: 'Victim' });

      const response = await http()
        .patch('/profiles/me')
        .query({ id: victim, userId: victim })
        .set('Authorization', bearer(real))
        .set('x-user-id', victim)
        .send({ displayName: 'Attacker Was Here' });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id: real,
        displayName: 'Attacker Was Here',
      });
      expect((await getMe(victim)).body.displayName).toBe('Victim');
    });

    it('does not let an unauthenticated request use spoofed identity headers', async () => {
      const victim = newUserId();

      const response = await http()
        .get('/profiles/me')
        .query({ id: victim })
        .set('x-user-id', victim);

      expect(response.status).toBe(401);
      expect(await rowCount(victim)).toBe(0);
    });
  });
});
