import { generateKeyPairSync, randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { configureApp } from './../src/app.setup.js';
import { AppModule } from './../src/app.module.js';
import { AccessTokenService } from './../src/auth/access-token.service.js';
import { AuthSettings } from './../src/auth/auth-settings.js';
import { PasswordService } from './../src/auth/password.service.js';
import type { EnvironmentVariables } from './../src/config/env.validation.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

// Requires the local PostgreSQL container and the init_auth_schema migration.
// Every user created here has an email starting with a per-run prefix; the
// cleanup deletes only those users (their sessions cascade). Existing data is
// never touched, and nothing is truncated or reset.
describe('AccessTokenGuard and protected routes (e2e)', () => {
  const runId = randomUUID();
  const emailPrefix = `e2e-guard-${runId}-`;
  const newEmail = (name: string) => `${emailPrefix}${name}@example.test`;
  const PASSWORD = 'StrongPassword123!';
  const COOKIE_NAME = 'refresh_token';
  const REJECTION = {
    statusCode: 401,
    error: 'Unauthorized',
    message: 'Invalid or missing access token',
  };

  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let accessTokens: AccessTokenService;
  let settings: AuthSettings;
  let privateKeyPem: string;
  let passwordHash: string;
  const jwt = new JwtService();
  const capturedOutput: string[] = [];
  const sensitiveValues = new Set<string>();

  const createUser = (name: string) =>
    prisma.user.create({
      data: { email: newEmail(name), passwordHash },
      select: { id: true, email: true },
    });

  const me = (authorization?: string) => {
    const req = request(app.getHttpServer()).get('/auth/me');
    return authorization === undefined
      ? req
      : req.set('Authorization', authorization);
  };

  const cookieOf = (response: request.Response): string => {
    const header = response.headers['set-cookie'] as unknown;
    const found = (Array.isArray(header) ? (header as string[]) : []).find(
      (c) => c.startsWith(`${COOKIE_NAME}=`),
    );
    expect(found).toBeDefined();
    return found!.split(';')[0].slice(`${COOKIE_NAME}=`.length);
  };

  beforeAll(async () => {
    for (const stream of [process.stdout, process.stderr]) {
      const original = stream.write.bind(stream);
      vi.spyOn(stream, 'write').mockImplementation(((
        chunk: unknown,
        ...rest: unknown[]
      ) => {
        capturedOutput.push(String(chunk));
        return (original as (...args: unknown[]) => boolean)(chunk, ...rest);
      }) as typeof stream.write);
    }

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await configureApp(app);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    prisma = app.get(PrismaService);
    accessTokens = app.get(AccessTokenService);
    settings = app.get(AuthSettings);
    privateKeyPem = app
      .get<ConfigService<EnvironmentVariables, true>>(ConfigService)
      .get('JWT_ACCESS_PRIVATE_KEY', { infer: true });
    passwordHash = await app.get(PasswordService).hash(PASSWORD);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await prisma.user.deleteMany({
      where: { email: { startsWith: emailPrefix } },
    });
    await app.close();
  });

  describe('GET /auth/me', () => {
    it('rejects a request without an Authorization header', async () => {
      const response = await me();

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it.each([
      ['the Basic scheme', 'Basic dXNlcjpwYXNz'],
      ['no scheme', 'sometoken'],
      ['Bearer without a token', 'Bearer'],
      ['Bearer with an empty token', 'Bearer '],
      ['a token containing spaces', 'Bearer a b'],
      ['a token that is not a JWT', 'Bearer not-a-jwt'],
    ])('rejects an invalid Bearer format: %s', async (_name, header) => {
      const response = await me(header);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects a token signed with a different EC P-256 key', async () => {
      const { privateKey: foreignPrivateKey } = generateKeyPairSync('ec', {
        namedCurve: 'prime256v1',
      });
      const forged = jwt.sign(
        {},
        {
          privateKey: foreignPrivateKey,
          algorithm: 'ES256',
          issuer: settings.jwtIssuer,
          audience: settings.jwtAudience,
          subject: randomUUID(),
        },
      );

      const response = await me(`Bearer ${forged}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects a token whose payload was altered after signing', async () => {
      const { token } = await accessTokens.issue(randomUUID(), 'USER');
      const [header, , signature] = token.split('.');
      const payload = Buffer.from(
        JSON.stringify({
          sub: randomUUID(),
          iss: settings.jwtIssuer,
          aud: settings.jwtAudience,
          exp: 4_102_444_800,
        }),
      ).toString('base64url');

      const response = await me(`Bearer ${header}.${payload}.${signature}`);

      expect(response.status).toBe(401);
    });

    it('rejects an unsigned (alg none) token', async () => {
      const encode = (value: object) =>
        Buffer.from(JSON.stringify(value)).toString('base64url');
      const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
        sub: randomUUID(),
        iss: settings.jwtIssuer,
        aud: settings.jwtAudience,
        exp: 4_102_444_800,
      })}.`;

      const response = await me(`Bearer ${unsigned}`);

      expect(response.status).toBe(401);
    });

    it('rejects an HS256 token (including one signed with the public key)', async () => {
      const publicKeyPem = settings.jwtPublicKey.export({
        type: 'spki',
        format: 'pem',
      });
      const hs256 = jwt.sign(
        {},
        {
          secret: publicKeyPem,
          algorithm: 'HS256',
          issuer: settings.jwtIssuer,
          audience: settings.jwtAudience,
          subject: randomUUID(),
        },
      );

      const response = await me(`Bearer ${hs256}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects a token with an incorrect issuer or audience', async () => {
      const wrongIssuer = jwt.sign(
        {},
        {
          privateKey: settings.jwtPrivateKey,
          algorithm: 'ES256',
          issuer: 'wrong-issuer',
          audience: settings.jwtAudience,
          subject: randomUUID(),
        },
      );
      const wrongAudience = jwt.sign(
        {},
        {
          privateKey: settings.jwtPrivateKey,
          algorithm: 'ES256',
          issuer: settings.jwtIssuer,
          audience: 'wrong-audience',
          subject: randomUUID(),
        },
      );

      for (const token of [wrongIssuer, wrongAudience]) {
        const response = await me(`Bearer ${token}`);
        expect(response.status).toBe(401);
        expect(response.body).toEqual(REJECTION);
      }
    });

    it('rejects a validly signed token without a subject', async () => {
      const noSubject = jwt.sign(
        {},
        {
          privateKey: settings.jwtPrivateKey,
          algorithm: 'ES256',
          issuer: settings.jwtIssuer,
          audience: settings.jwtAudience,
        },
      );

      const response = await me(`Bearer ${noSubject}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects an expired token', async () => {
      const expired = jwt.sign(
        {},
        {
          privateKey: settings.jwtPrivateKey,
          algorithm: 'ES256',
          issuer: settings.jwtIssuer,
          audience: settings.jwtAudience,
          subject: randomUUID(),
          expiresIn: -10,
        },
      );

      const response = await me(`Bearer ${expired}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('returns the authenticated user id for a valid token', async () => {
      const user = await createUser('me-ok');
      const { token } = await accessTokens.issue(user.id, 'USER');
      sensitiveValues.add(token);

      const response = await me(`Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ id: user.id, role: 'USER' });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.text).not.toMatch(/email|passwordHash|argon2/i);
    });

    it('works with a token obtained from POST /auth/login', async () => {
      const user = await createUser('me-login');
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: user.email, password: PASSWORD })
        .expect(200);
      sensitiveValues.add(login.body.accessToken);
      sensitiveValues.add(cookieOf(login));

      const response = await me(`Bearer ${login.body.accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ id: user.id, role: 'USER' });
    });

    it('identifies the caller by the token, never by query, body or other headers', async () => {
      const user = await createUser('me-spoof');
      const { token } = await accessTokens.issue(user.id, 'USER');
      sensitiveValues.add(token);

      const response = await request(app.getHttpServer())
        .get('/auth/me')
        .query({ userId: 'attacker', id: 'attacker', sub: 'attacker' })
        .set('Authorization', `Bearer ${token}`)
        .set('X-User-Id', 'attacker');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ id: user.id, role: 'USER' });
    });

    it('does not accept the token from a query parameter or cookie', async () => {
      const { token } = await accessTokens.issue(randomUUID(), 'USER');
      sensitiveValues.add(token);

      const viaQuery = await request(app.getHttpServer())
        .get('/auth/me')
        .query({ access_token: token });
      const viaCookie = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Cookie', `access_token=${token}`);

      expect(viaQuery.status).toBe(401);
      expect(viaCookie.status).toBe(401);
    });
  });

  describe('public auth endpoints', () => {
    it('POST /auth/register works without an access token', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email: newEmail('public-register'), password: PASSWORD });

      expect(response.status).toBe(200);
      expect(response.body.challengeId).toEqual(expect.any(String));
    });

    it('POST /auth/login works without an access token', async () => {
      const user = await createUser('public-login');

      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: user.email, password: PASSWORD });

      expect(response.status).toBe(200);
      expect(response.body.accessToken).toEqual(expect.any(String));
      sensitiveValues.add(response.body.accessToken);
      sensitiveValues.add(cookieOf(response));
    });

    it('POST /auth/refresh works without an access token', async () => {
      const user = await createUser('public-refresh');
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: user.email, password: PASSWORD })
        .expect(200);
      const refreshToken = cookieOf(login);
      sensitiveValues.add(refreshToken);

      const response = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', `${COOKIE_NAME}=${refreshToken}`);

      expect(response.status).toBe(200);
      sensitiveValues.add(response.body.accessToken);
      sensitiveValues.add(cookieOf(response));
    });

    it('POST /auth/logout works without an access token', async () => {
      const response = await request(app.getHttpServer()).post('/auth/logout');

      expect(response.status).toBe(204);
    });

    it('public endpoints ignore an invalid Authorization header instead of rejecting it', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', 'Bearer not-a-jwt');

      expect(response.status).toBe(204);
    });

    it('their own failures are not the guard rejection', async () => {
      const response = await request(app.getHttpServer()).post('/auth/refresh');

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Invalid or expired refresh token');
    });

    it('GET / stays public', async () => {
      const response = await request(app.getHttpServer()).get('/');

      expect(response.status).toBe(200);
      expect(response.text).toBe('Hello World!');
    });
  });

  describe('secret hygiene', () => {
    it('never wrote a token to stdout/stderr (logs)', () => {
      expect(sensitiveValues.size).toBeGreaterThan(5);
      const output = capturedOutput.join('');
      for (const value of sensitiveValues) {
        expect(output.includes(value)).toBe(false);
      }
      expect(output).not.toContain(privateKeyPem);
      const keyBodySnippet = privateKeyPem.split('\n')[1];
      if (keyBodySnippet) {
        expect(output).not.toContain(keyBodySnippet);
      }
    });
  });
});
