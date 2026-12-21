import { randomUUID } from 'node:crypto';

import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { OutboxWriterService } from './../src/outbox/outbox-writer.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import type { UserProfileUpdatedV1Payload } from './../src/profiles/events/user-profile-updated.event.js';
import { generateLibrisIdSuffix } from './../src/profiles/libris-id.js';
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
    'librisId',
    'preferredGenres',
    'updatedAt',
  ];
  const PUBLIC_PROFILE_KEYS = [
    'avatarUrl',
    'bio',
    'displayName',
    'id',
    'librisId',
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
    await prisma.outboxEvent.deleteMany({
      where: { aggregateId: { in: createdIds } },
    });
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
        preferredGenres: [],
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
        data: {
          id: userId,
          librisId: generateLibrisIdSuffix(),
          displayName: 'Preexisting',
          bio: 'Bio',
        },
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

    it('does not use an id from the path on /profiles/me', async () => {
      const owner = newUserId();
      await patchMe(owner, { displayName: 'Owner' });

      const response = await getMe(owner);

      expect(response.body.id).toBe(owner);
    });
  });

  describe('GET /profiles/:userId', () => {
    const getById = (viewerId: string, targetId: string) =>
      http()
        .get(`/profiles/${targetId}`)
        .set('Authorization', bearer(viewerId));

    it('returns 404 for a missing profile without creating a row', async () => {
      const viewer = newUserId();
      const missing = randomUUID();

      const response = await getById(viewer, missing);

      expect(response.status).toBe(404);
      expect(await rowCount(missing)).toBe(0);
    });

    it('returns an existing profile and omits internal fields', async () => {
      const viewer = newUserId();
      const target = newUserId();
      await patchMe(target, {
        displayName: 'Public Reader',
        bio: 'Hello',
        avatarUrl: 'https://example.com/a.png',
      });

      const response = await getById(viewer, target);

      expect(response.status).toBe(200);
      expect(Object.keys(response.body).sort()).toEqual(PUBLIC_PROFILE_KEYS);
      expect(response.body).toMatchObject({
        id: target,
        displayName: 'Public Reader',
        bio: 'Hello',
        avatarUrl: 'https://example.com/a.png',
      });
      expect(response.body).not.toHaveProperty('email');
    });

    it('rejects a non-UUID path parameter', async () => {
      const response = await http()
        .get('/profiles/not-a-uuid')
        .set('Authorization', bearer(newUserId()));

      expect(response.status).toBe(400);
    });

    it('requires authentication', async () => {
      const response = await http().get(`/profiles/${randomUUID()}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });
  });

  describe('POST /profiles/batch', () => {
    const batch = (viewerId: string, body: unknown) =>
      http()
        .post('/profiles/batch')
        .set('Authorization', bearer(viewerId))
        .send(body as object);

    it('returns only existing profiles in request order', async () => {
      const viewer = newUserId();
      const first = newUserId();
      const second = newUserId();
      const missing = randomUUID();
      await patchMe(first, { displayName: 'First' });
      await patchMe(second, { displayName: 'Second' });

      const response = await batch(viewer, {
        ids: [second, missing, first],
      });

      expect(response.status).toBe(200);
      expect(response.body.items).toHaveLength(2);
      expect(response.body.items[0].id).toBe(second);
      expect(response.body.items[1].id).toBe(first);
      expect(await rowCount(missing)).toBe(0);
    });

    it('rejects duplicate ids, empty arrays and invalid UUIDs', async () => {
      const viewer = newUserId();
      const id = newUserId();

      expect((await batch(viewer, { ids: [] })).status).toBe(400);
      expect(
        (
          await batch(viewer, {
            ids: [id, id],
          })
        ).status,
      ).toBe(400);
      expect((await batch(viewer, { ids: ['not-a-uuid'] })).status).toBe(400);
      expect(
        (
          await batch(viewer, {
            ids: Array.from({ length: 51 }, () => randomUUID()),
          })
        ).status,
      ).toBe(400);
    });

    it('does not create rows for missing ids', async () => {
      const viewer = newUserId();
      const missing = randomUUID();

      const response = await batch(viewer, { ids: [missing] });

      expect(response.status).toBe(200);
      expect(response.body.items).toEqual([]);
      expect(await rowCount(missing)).toBe(0);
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

  describe('transactional outbox events (UserProfileUpdated.v1)', () => {
    const outboxFor = (userId: string) =>
      prisma.outboxEvent.findMany({
        where: { aggregateId: userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
    const storedProfile = (userId: string) =>
      prisma.userProfile.findUnique({ where: { id: userId } });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('creates one PENDING event with the full profile snapshot on a meaningful update', async () => {
      const userId = newUserId();
      await getMe(userId);
      expect(await outboxFor(userId)).toHaveLength(0);

      const response = await patchMe(userId, {
        displayName: 'Reader One',
        bio: 'I like books.',
        avatarUrl: 'https://cdn.example.com/avatars/1.png',
      });

      expect(response.status).toBe(200);
      const profileRow = await storedProfile(userId);
      expect(profileRow?.profileVersion).toBe(1);

      const events = await outboxFor(userId);
      expect(events).toHaveLength(1);
      const [event] = events;
      expect(event.status).toBe('PENDING');
      expect(event.retryCount).toBe(0);
      expect(event.publishedAt).toBeNull();
      expect(event.lockedAt).toBeNull();
      expect(event.lockedBy).toBeNull();
      expect(event.lastError).toBeNull();
      expect(event.aggregateType).toBe('UserProfile');
      expect(event.aggregateId).toBe(userId);
      expect(event.eventType).toBe('UserProfileUpdated.v1');
      expect(event.eventVersion).toBe(1);

      const payload = event.payload as unknown as UserProfileUpdatedV1Payload;
      expect(payload).toStrictEqual({
        eventId: event.id,
        eventType: 'UserProfileUpdated.v1',
        eventVersion: 1,
        occurredAt: event.createdAt.toISOString(),
        producer: 'user-service',
        aggregateType: 'UserProfile',
        aggregateId: userId,
        userId,
        profileVersion: 1,
        changedFields: ['displayName', 'bio', 'avatarUrl'],
        created: false,
        profile: {
          displayName: 'Reader One',
          bio: 'I like books.',
          avatarUrl: 'https://cdn.example.com/avatars/1.png',
          preferredGenres: [],
          createdAt: response.body.createdAt,
          updatedAt: response.body.updatedAt,
        },
      });
    });

    it('records only genuinely changed fields in changedFields while snapshotting all fields', async () => {
      const userId = newUserId();
      await patchMe(userId, {
        displayName: 'Stable Name',
        bio: 'Old Bio',
        avatarUrl: 'https://example.com/keep.png',
      });

      const updated = await patchMe(userId, {
        displayName: 'Stable Name',
        bio: 'New Bio',
      });

      expect(updated.status).toBe(200);
      const events = await outboxFor(userId);
      expect(events).toHaveLength(2);

      const secondPayload = events[1]
        .payload as unknown as UserProfileUpdatedV1Payload;
      expect(secondPayload.profileVersion).toBe(2);
      expect(secondPayload.created).toBe(false);
      expect(secondPayload.changedFields).toEqual(['bio']);
      expect(secondPayload.profile).toStrictEqual({
        displayName: 'Stable Name',
        bio: 'New Bio',
        avatarUrl: 'https://example.com/keep.png',
        preferredGenres: [],
        createdAt: updated.body.createdAt,
        updatedAt: updated.body.updatedAt,
      });
    });

    it('increments profileVersion once per meaningful update', async () => {
      const userId = newUserId();

      await patchMe(userId, { displayName: 'V1' }).expect(200);
      await patchMe(userId, { bio: 'V2' }).expect(200);
      await patchMe(userId, {
        avatarUrl: 'https://example.com/v3.png',
      }).expect(200);

      expect((await storedProfile(userId))?.profileVersion).toBe(3);

      const events = await outboxFor(userId);
      expect(events).toHaveLength(3);
      expect(
        events.map(
          (e) =>
            (e.payload as unknown as UserProfileUpdatedV1Payload)
              .profileVersion,
        ),
      ).toEqual([1, 2, 3]);
    });

    it('creates no additional event and leaves profileVersion and updatedAt unchanged on repeated PATCH', async () => {
      const userId = newUserId();
      const first = await patchMe(userId, {
        displayName: 'Idempotent',
        bio: 'Unchanged',
      });
      expect(first.status).toBe(200);

      await new Promise((resolve) => setTimeout(resolve, 15));
      const second = await patchMe(userId, {
        displayName: 'Idempotent',
        bio: 'Unchanged',
      });
      const third = await patchMe(userId, { avatarUrl: null });

      expect(second.status).toBe(200);
      expect(second.body).toEqual(first.body);
      expect(third.status).toBe(200);
      expect(third.body).toEqual(first.body);
      expect((await storedProfile(userId))?.profileVersion).toBe(1);
      expect(await outboxFor(userId)).toHaveLength(1);
    });

    it('creates version 1 and one event with created: true for a missing profile with meaningful values', async () => {
      const userId = newUserId();

      const response = await patchMe(userId, {
        displayName: 'Abin',
        bio: null,
      });

      expect(response.status).toBe(200);
      expect((await storedProfile(userId))?.profileVersion).toBe(1);

      const events = await outboxFor(userId);
      expect(events).toHaveLength(1);
      const payload = events[0]
        .payload as unknown as UserProfileUpdatedV1Payload;
      expect(payload).toMatchObject({
        eventId: events[0].id,
        eventType: 'UserProfileUpdated.v1',
        eventVersion: 1,
        userId,
        aggregateId: userId,
        profileVersion: 1,
        changedFields: ['displayName'],
        created: true,
        profile: {
          displayName: 'Abin',
          bio: null,
          avatarUrl: null,
          preferredGenres: [],
          createdAt: response.body.createdAt,
          updatedAt: response.body.updatedAt,
        },
      });
    });

    it('creates an empty profile at version 0 with no event for a missing profile given null-only values', async () => {
      const userId = newUserId();

      const response = await patchMe(userId, {
        bio: null,
        avatarUrl: null,
      });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id: userId,
        displayName: null,
        bio: null,
        avatarUrl: null,
        preferredGenres: [],
      });
      const stored = await storedProfile(userId);
      expect(stored).not.toBeNull();
      expect(stored?.profileVersion).toBe(0);
      expect(await outboxFor(userId)).toHaveLength(0);
    });

    it('creates no event when GET lazily creates or reads a profile', async () => {
      const userId = newUserId();

      const firstBatch = await Promise.all(
        Array.from({ length: 5 }, () => getMe(userId)),
      );
      for (const response of firstBatch) {
        expect(response.status).toBe(200);
      }
      await getMe(userId).expect(200);

      expect((await storedProfile(userId))?.profileVersion).toBe(0);
      expect(await outboxFor(userId)).toHaveLength(0);
    });

    it('rolls back an existing profile update in PostgreSQL when outbox insertion fails', async () => {
      const userId = newUserId();
      const before = await patchMe(userId, { displayName: 'Committed Name' });
      expect(before.status).toBe(200);

      const outboxWriter = app.get(OutboxWriterService);
      vi.spyOn(outboxWriter, 'enqueue').mockImplementationOnce((tx) =>
        // Violates `outbox_events_event_version_positive_check` inside Postgres.
        tx.outboxEvent.create({
          data: {
            aggregateType: 'UserProfile',
            aggregateId: userId,
            eventType: 'UserProfileUpdated.v1',
            eventVersion: 0,
            payload: {},
          },
          select: { id: true },
        }),
      );

      const failed = await patchMe(userId, {
        displayName: 'Rolled Back Name',
        bio: 'Rolled Back Bio',
      });

      expect(failed.status).toBe(500);
      expect(failed.text).not.toContain('Rolled Back Name');

      const afterRow = await storedProfile(userId);
      expect(afterRow?.displayName).toBe('Committed Name');
      expect(afterRow?.bio).toBeNull();
      expect(afterRow?.profileVersion).toBe(1);
      expect(afterRow?.updatedAt.toISOString()).toBe(before.body.updatedAt);
      expect(await outboxFor(userId)).toHaveLength(1);
    });

    it('rolls back initial profile creation in PostgreSQL when outbox insertion fails', async () => {
      const userId = newUserId();
      const outboxWriter = app.get(OutboxWriterService);
      vi.spyOn(outboxWriter, 'enqueue').mockImplementationOnce((tx) =>
        tx.outboxEvent.create({
          data: {
            aggregateType: 'UserProfile',
            aggregateId: userId,
            eventType: 'UserProfileUpdated.v1',
            eventVersion: 0,
            payload: {},
          },
          select: { id: true },
        }),
      );

      const failed = await patchMe(userId, { displayName: 'Should Not Exist' });

      expect(failed.status).toBe(500);
      expect(await rowCount(userId)).toBe(0);
      expect(await outboxFor(userId)).toHaveLength(0);
    });

    it('serializes concurrent updates on an existing profile without duplicate versions or lost changes', async () => {
      const userId = newUserId();
      await patchMe(userId, { displayName: 'Initial' }).expect(200);

      const disjointResponses = await Promise.all([
        patchMe(userId, { displayName: 'Concurrent Name' }),
        patchMe(userId, { bio: 'Concurrent Bio' }),
        patchMe(userId, { avatarUrl: 'https://example.com/concurrent.png' }),
      ]);
      for (const res of disjointResponses) {
        expect(res.status).toBe(200);
      }

      const afterDisjoint = await storedProfile(userId);
      expect(afterDisjoint).toMatchObject({
        displayName: 'Concurrent Name',
        bio: 'Concurrent Bio',
        avatarUrl: 'https://example.com/concurrent.png',
        profileVersion: 4,
      });

      // Follow up with a burst of 8 concurrent updates on the same field.
      const burstResponses = await Promise.all(
        Array.from({ length: 8 }, (_v, i) =>
          patchMe(userId, { bio: `Revision ${i + 1}` }),
        ),
      );
      for (const res of burstResponses) {
        expect(res.status).toBe(200);
      }

      const finalRow = await storedProfile(userId);
      expect(finalRow?.profileVersion).toBe(12);

      const events = await outboxFor(userId);
      expect(events).toHaveLength(12);
      const payloads = events.map(
        (e) => e.payload as unknown as UserProfileUpdatedV1Payload,
      );
      const versions = payloads
        .map((p) => p.profileVersion)
        .sort((a, b) => a - b);
      expect(versions).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

      const latestEvent = payloads.find((p) => p.profileVersion === 12);
      expect(latestEvent?.profile).toMatchObject({
        displayName: finalRow?.displayName,
        bio: finalRow?.bio,
        avatarUrl: finalRow?.avatarUrl,
      });
    });

    it('avoids duplicate creation events and preserves changes on concurrent first-time PATCH requests', async () => {
      const userId = newUserId();

      const responses = await Promise.all([
        patchMe(userId, { displayName: 'Abin' }),
        patchMe(userId, { displayName: 'Abin' }),
        patchMe(userId, { bio: 'Distributed systems' }),
        patchMe(userId, { avatarUrl: 'https://example.com/avatar.png' }),
      ]);

      for (const response of responses) {
        expect(response.status).toBe(200);
      }

      const finalRow = await storedProfile(userId);
      expect(finalRow).toMatchObject({
        id: userId,
        displayName: 'Abin',
        bio: 'Distributed systems',
        avatarUrl: 'https://example.com/avatar.png',
        profileVersion: 3,
      });

      const events = await outboxFor(userId);
      expect(events).toHaveLength(3);
      const payloads = events.map(
        (e) => e.payload as unknown as UserProfileUpdatedV1Payload,
      );

      const creationEvents = payloads.filter((p) => p.created);
      expect(creationEvents).toHaveLength(1);
      expect(creationEvents[0].profileVersion).toBe(1);

      const versions = payloads
        .map((p) => p.profileVersion)
        .sort((a, b) => a - b);
      expect(versions).toEqual([1, 2, 3]);
    });

    it('stores no authentication secrets in the payload and logs no profile contents', async () => {
      const userId = newUserId();
      const rawJwt = signTestToken(e2eKeys.privateKey, { subject: userId });
      const loggedChunks: string[] = [];

      for (const stream of [process.stdout, process.stderr]) {
        const original = stream.write.bind(stream);
        vi.spyOn(stream, 'write').mockImplementation(((
          chunk: unknown,
          ...rest: unknown[]
        ) => {
          loggedChunks.push(String(chunk));
          return (original as (...args: unknown[]) => boolean)(chunk, ...rest);
        }) as typeof stream.write);
      }

      const response = await http()
        .patch('/profiles/me')
        .set('Authorization', `Bearer ${rawJwt}`)
        .send({
          displayName: 'DistinctiveName98765',
          bio: 'DistinctiveBio98765',
        });

      expect(response.status).toBe(200);

      const events = await outboxFor(userId);
      expect(events).toHaveLength(1);
      const payload = events[0]
        .payload as unknown as UserProfileUpdatedV1Payload;

      expect(Object.keys(payload).sort()).toEqual([
        'aggregateId',
        'aggregateType',
        'changedFields',
        'created',
        'eventId',
        'eventType',
        'eventVersion',
        'occurredAt',
        'producer',
        'profile',
        'profileVersion',
        'userId',
      ]);
      expect(Object.keys(payload.profile).sort()).toEqual([
        'avatarUrl',
        'bio',
        'createdAt',
        'displayName',
        'preferredGenres',
        'updatedAt',
      ]);

      const serializedPayload = JSON.stringify(payload);
      expect(serializedPayload).not.toContain(rawJwt);
      expect(serializedPayload).not.toMatch(
        /password|secret|token|bearer|authorization|cookie|private|public_key/i,
      );

      const combinedLogs = loggedChunks.join('');
      expect(combinedLogs).not.toContain(rawJwt);
      expect(combinedLogs).not.toContain('DistinctiveName98765');
      expect(combinedLogs).not.toContain('DistinctiveBio98765');
      expect(combinedLogs).not.toContain(events[0].id);
    });
  });
});
