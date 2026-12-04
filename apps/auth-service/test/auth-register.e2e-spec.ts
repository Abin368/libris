import { randomUUID } from 'node:crypto';

import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { verify } from 'argon2';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

// Requires the local PostgreSQL container and the init_auth_schema migration.
// Every user created here has an email starting with a per-run prefix, and only
// those rows are removed afterwards; existing data is never touched.
describe('POST /auth/register (e2e)', () => {
  const runId = randomUUID();
  const emailPrefix = `e2e-register-${runId}-`;
  const newEmail = (name: string) => `${emailPrefix}${name}@example.test`;
  const PASSWORD = 'StrongPassword123!';

  let app: NestFastifyApplication;
  let prisma: PrismaService;

  const register = (body: unknown) =>
    request(app.getHttpServer())
      .post('/auth/register')
      .send(body as object);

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
    await prisma.user.deleteMany({
      where: { email: { startsWith: emailPrefix } },
    });
    await app.close();
  });

  it('registers a user, returns a session, and never leaks secrets', async () => {
    const email = newEmail('success');

    const response = await register({ email, password: PASSWORD });

    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(Object.keys(response.body).sort()).toEqual([
      'accessToken',
      'expiresIn',
      'tokenType',
      'user',
    ]);
    expect(response.body.tokenType).toBe('Bearer');
    expect(response.body.accessToken.split('.')).toHaveLength(3);
    expect(response.body.user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.user.role).toBe('USER');
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringMatching(/refresh_token=/)]),
    );
    expect(response.text).not.toContain('passwordHash');
    expect(response.text).not.toContain('argon2');
    expect(response.text).not.toContain(PASSWORD);
  });

  it('persists the user with a normalized email and an Argon2id hash', async () => {
    const email = newEmail('persist');

    const response = await register({
      email: `  ${email.toUpperCase()}  `,
      password: PASSWORD,
    });

    expect(response.status).toBe(201);
    expect(response.body.user.id).toMatch(/^[0-9a-f-]{36}$/);

    const stored = await prisma.user.findUnique({ where: { email } });
    expect(stored).not.toBeNull();
    expect(stored?.id).toBe(response.body.user.id);
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored?.passwordHash).not.toContain(PASSWORD);
    await expect(verify(stored!.passwordHash, PASSWORD)).resolves.toBe(true);
  });

  it('stores the password exactly as sent (no trimming)', async () => {
    const email = newEmail('spaces');
    const password = `  ${PASSWORD}  `;

    const response = await register({ email, password });

    expect(response.status).toBe(201);
    const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
    await expect(verify(stored.passwordHash, password)).resolves.toBe(true);
    await expect(verify(stored.passwordHash, PASSWORD)).resolves.toBe(false);
  });

  it('returns 409 when the email is already registered', async () => {
    const email = newEmail('duplicate');
    await register({ email, password: PASSWORD }).expect(201);

    const response = await register({
      email: email.toUpperCase(),
      password: 'AnotherPassword456!',
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      statusCode: 409,
      error: 'Conflict',
      message: 'An account with this email already exists',
    });
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it('allows only one of several concurrent registrations of the same email', async () => {
    const email = newEmail('concurrent');

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => register({ email, password: PASSWORD })),
    );

    const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    for (const response of responses) {
      expect(response.text).not.toMatch(/prisma|constraint|P2002|users_email/i);
    }
  });

  describe('validation (400)', () => {
    const cases: [string, unknown][] = [
      ['an invalid email', { email: 'not-an-email', password: PASSWORD }],
      ['a missing email', { password: PASSWORD }],
      ['a missing password', { email: 'user@example.test' }],
      ['an empty body', {}],
      [
        'a password shorter than 12 characters',
        { email: 'user@example.test', password: 'Short123!' },
      ],
      [
        'a password longer than 128 characters',
        { email: 'user@example.test', password: 'a'.repeat(129) },
      ],
      [
        'a non-string password',
        { email: 'user@example.test', password: 12345678901234 },
      ],
      [
        'an unexpected property',
        { email: 'user@example.test', password: PASSWORD, role: 'admin' },
      ],
    ];

    it.each(cases)('rejects %s', async (_name, body) => {
      const countBefore = await prisma.user.count();

      const response = await register(body);

      expect(response.status).toBe(400);
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Bad Request');
      expect(await prisma.user.count()).toBe(countBefore);
    });

    it('does not echo the password or leak internals in validation errors', async () => {
      const password = 'tooShort!';

      const response = await register({
        email: 'user@example.test',
        password,
        extra: true,
      });

      expect(response.status).toBe(400);
      expect(response.text).not.toContain(password);
      expect(response.text).not.toMatch(/stack|prisma|node_modules/i);
    });

    it('rejects a malformed JSON body with 400', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .set('Content-Type', 'application/json')
        .send('{"email": ');

      expect(response.status).toBe(400);
    });
  });
});
