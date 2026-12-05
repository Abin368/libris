import { randomUUID } from 'node:crypto';

import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { verify } from 'argon2';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { OtpService } from './../src/auth/otp.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

// Requires the local PostgreSQL container and applied auth migrations.
// Every user/challenge created here uses a per-run email prefix; only those
// rows are removed afterwards; existing data is never touched.
describe('POST /auth/register (e2e)', () => {
  const runId = randomUUID();
  const emailPrefix = `e2e-register-${runId}-`;
  const newEmail = (name: string) => `${emailPrefix}${name}@example.test`;
  const PASSWORD = 'StrongPassword123!';
  const FIXED_OTP = '123456';

  let app: NestFastifyApplication;
  let prisma: PrismaService;

  const startRegister = (body: unknown) =>
    request(app.getHttpServer())
      .post('/auth/register')
      .send(body as object);

  const verifyRegister = (challengeId: string, otp: string) =>
    request(app.getHttpServer())
      .post('/auth/register/verify')
      .send({ challengeId, otp });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OtpService)
      .useValue({
        generate: () => FIXED_OTP,
        hash: (otp: string) => `hash:${otp}`,
        verify: (otp: string, storedHash: string) =>
          storedHash === `hash:${otp}`,
      })
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.registrationChallenge.deleteMany({
      where: { email: { startsWith: emailPrefix } },
    });
    await prisma.user.deleteMany({
      where: { email: { startsWith: emailPrefix } },
    });
    await app.close();
  });

  it('starts registration with an OTP challenge and does not create a user yet', async () => {
    const email = newEmail('start');

    const response = await startRegister({ email, password: PASSWORD });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(Object.keys(response.body).sort()).toEqual([
      'challengeId',
      'expiresIn',
      'message',
      'resendAvailableIn',
    ]);
    expect(response.body.challengeId).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(
      await prisma.registrationChallenge.count({ where: { email } }),
    ).toBe(1);
    expect(response.text).not.toContain(PASSWORD);
    expect(response.text).not.toContain(FIXED_OTP);
  });

  it('verifies OTP, creates a verified user, and returns a session', async () => {
    const email = newEmail('success');

    const start = await startRegister({ email, password: PASSWORD }).expect(
      200,
    );
    const response = await verifyRegister(
      start.body.challengeId,
      FIXED_OTP,
    );

    expect(response.status).toBe(201);
    expect(Object.keys(response.body).sort()).toEqual([
      'accessToken',
      'expiresIn',
      'tokenType',
      'user',
    ]);
    expect(response.body.tokenType).toBe('Bearer');
    expect(response.body.accessToken.split('.')).toHaveLength(3);
    expect(response.body.user.role).toBe('USER');
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringMatching(/refresh_token=/)]),
    );

    const stored = await prisma.user.findUnique({ where: { email } });
    expect(stored).not.toBeNull();
    expect(stored?.emailVerifiedAt).not.toBeNull();
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(verify(stored!.passwordHash!, PASSWORD)).resolves.toBe(true);
    expect(response.text).not.toContain('passwordHash');
    expect(response.text).not.toContain(PASSWORD);
  });

  it('normalizes email and keeps password whitespace intact', async () => {
    const email = newEmail('persist');
    const password = `  ${PASSWORD}  `;

    const start = await startRegister({
      email: `  ${email.toUpperCase()}  `,
      password,
    }).expect(200);
    const response = await verifyRegister(
      start.body.challengeId,
      FIXED_OTP,
    ).expect(201);

    const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(stored.id).toBe(response.body.user.id);
    await expect(verify(stored.passwordHash!, password)).resolves.toBe(true);
    await expect(verify(stored.passwordHash!, PASSWORD)).resolves.toBe(false);
  });

  it('returns 409 when the email is already registered', async () => {
    const email = newEmail('duplicate');
    const first = await startRegister({ email, password: PASSWORD }).expect(
      200,
    );
    await verifyRegister(first.body.challengeId, FIXED_OTP).expect(201);

    const response = await startRegister({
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

  it('rejects an invalid OTP without creating a user', async () => {
    const email = newEmail('bad-otp');
    const start = await startRegister({ email, password: PASSWORD }).expect(
      200,
    );

    const response = await verifyRegister(start.body.challengeId, '000000');

    expect(response.status).toBe(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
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

      const response = await startRegister(body);

      expect(response.status).toBe(400);
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Bad Request');
      expect(await prisma.user.count()).toBe(countBefore);
    });

    it('does not echo the password or leak internals in validation errors', async () => {
      const password = 'tooShort!';

      const response = await startRegister({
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
