import { randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { configureApp } from './../src/app.setup.js';
import { AppModule } from './../src/app.module.js';
import { AccessTokenService } from './../src/auth/access-token.service.js';
import { PasswordService } from './../src/auth/password.service.js';
import { RefreshTokenService } from './../src/auth/refresh-token.service.js';
import type { EnvironmentVariables } from './../src/config/env.validation.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

// Requires the local PostgreSQL container and the init_auth_schema migration.
// Every user created here has an email starting with a per-run prefix; the
// cleanup deletes only those users (their sessions cascade). Existing data is
// never touched, and nothing is truncated or reset.
describe('Login, refresh and logout (e2e)', () => {
  const runId = randomUUID();
  const emailPrefix = `e2e-session-${runId}-`;
  const newEmail = (name: string) => `${emailPrefix}${name}@example.test`;
  const PASSWORD = 'StrongPassword123!';
  const COOKIE_NAME = 'refresh_token';

  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let accessTokens: AccessTokenService;
  let refreshTokens: RefreshTokenService;
  let passwordHash: string;
  let accessTtl: number;
  let jwtIssuer: string;
  let jwtAudience: string;
  let refreshTtl: number;
  let cookiePath: string;

  // Everything sensitive this suite ever saw; none of it may reach the logs.
  const sensitiveValues = new Set<string>();
  const capturedOutput: string[] = [];

  const createUser = async (name: string) => {
    const email = newEmail(name);
    const user = await prisma.user.create({
      data: { email, passwordHash },
      select: { id: true, email: true },
    });
    return user;
  };

  const login = (body: unknown) =>
    request(app.getHttpServer())
      .post('/auth/login')
      .send(body as object);

  const refresh = (cookie?: string) => {
    const req = request(app.getHttpServer()).post('/auth/refresh');
    return cookie === undefined ? req : req.set('Cookie', cookie);
  };

  const logout = (cookie?: string) => {
    const req = request(app.getHttpServer()).post('/auth/logout');
    return cookie === undefined ? req : req.set('Cookie', cookie);
  };

  const setCookieHeaders = (response: request.Response): string[] => {
    const header = response.headers['set-cookie'] as unknown;
    return Array.isArray(header) ? (header as string[]) : [];
  };

  const refreshCookieHeader = (response: request.Response): string => {
    const found = setCookieHeaders(response).find((c) =>
      c.startsWith(`${COOKIE_NAME}=`),
    );
    expect(found, 'expected a refresh_token Set-Cookie header').toBeDefined();
    return found!;
  };

  const cookieValue = (setCookie: string): string =>
    setCookie.split(';')[0].slice(`${COOKIE_NAME}=`.length);

  const attributes = (setCookie: string): string[] =>
    setCookie
      .split(';')
      .slice(1)
      .map((a) => a.trim());

  /** Logs in and returns the raw refresh token and the access token. */
  const loginAs = async (email: string) => {
    const response = await login({ email, password: PASSWORD }).expect(200);
    const refreshToken = cookieValue(refreshCookieHeader(response));
    sensitiveValues.add(refreshToken);
    sensitiveValues.add(response.body.accessToken);
    return { response, refreshToken, accessToken: response.body.accessToken };
  };

  const sessionFor = (token: string) =>
    prisma.refreshSession.findUnique({
      where: { tokenHash: refreshTokens.hash(token) },
    });

  const insertSession = async (
    userId: string,
    overrides: {
      familyId?: string;
      expiresAt?: Date;
      revokedAt?: Date | null;
    } = {},
  ) => {
    const { token, tokenHash } = refreshTokens.generate();
    sensitiveValues.add(token);
    await prisma.refreshSession.create({
      data: {
        userId,
        familyId: overrides.familyId ?? randomUUID(),
        tokenHash,
        expiresAt: overrides.expiresAt ?? new Date(Date.now() + 3_600_000),
        revokedAt: overrides.revokedAt ?? null,
      },
    });
    return token;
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
    refreshTokens = app.get(RefreshTokenService);
    const config =
      app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
    accessTtl = config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
    jwtIssuer = config.get('JWT_ISSUER', { infer: true });
    jwtAudience = config.get('JWT_AUDIENCE', { infer: true });
    refreshTtl = config.get('REFRESH_TOKEN_TTL_SECONDS', { infer: true });
    cookiePath = config.get('REFRESH_COOKIE_PATH', { infer: true });
    passwordHash = await app.get(PasswordService).hash(PASSWORD);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    // Sessions are removed by the ON DELETE CASCADE of their users.
    await prisma.user.deleteMany({
      where: { email: { startsWith: emailPrefix } },
    });
    await app.close();
  });

  describe('POST /auth/login', () => {
    it('logs in and returns an access token without any refresh token in the body', async () => {
      const user = await createUser('login-ok');

      const { response, accessToken } = await loginAs(user.email);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        accessToken: expect.any(String),
        tokenType: 'Bearer',
        expiresIn: accessTtl,
        user: { id: user.id, role: 'USER' },
      });
      expect(accessTtl).toBeGreaterThan(0);
      expect(response.headers['cache-control']).toBe('no-store');
      const refreshToken = cookieValue(refreshCookieHeader(response));
      expect(response.text).not.toContain(refreshToken);
      expect(response.text).not.toMatch(
        /refresh|passwordHash|argon2|tokenHash/i,
      );
      expect(accessToken.split('.')).toHaveLength(3);
    });

    it('issues a correctly signed ES256 token containing sub, role, jti, iss, aud, iat and exp', async () => {
      const user = await createUser('claims');

      const { accessToken } = await loginAs(user.email);

      const claims = await accessTokens.verify(accessToken);
      expect(Object.keys(claims).sort()).toEqual([
        'aud',
        'exp',
        'iat',
        'iss',
        'jti',
        'role',
        'sub',
      ]);
      expect(claims.sub).toBe(user.id);
      expect(claims.role).toBe('USER');
      expect(claims.iss).toBe(jwtIssuer);
      expect(claims.aud).toBe(jwtAudience);
      expect(claims.jti).toMatch(/^[0-9a-f-]{36}$/);
      expect(claims.exp - claims.iat).toBe(accessTtl);
      const header = JSON.parse(
        Buffer.from(accessToken.split('.')[0], 'base64url').toString(),
      );
      expect(header.alg).toBe('ES256');
    });

    it('sets a hardened refresh cookie', async () => {
      const user = await createUser('cookie-flags');

      const { response } = await loginAs(user.email);

      const setCookie = refreshCookieHeader(response);
      const attrs = attributes(setCookie);
      expect(attrs).toContain('HttpOnly');
      expect(attrs).toContain('SameSite=Strict');
      expect(attrs).toContain(`Path=${cookiePath}`);
      expect(attrs).toContain(`Max-Age=${refreshTtl}`);
      expect(attrs.some((a) => a.startsWith('Expires='))).toBe(true);
      // NODE_ENV is "test" here; Secure is asserted for production in the
      // RefreshCookieService unit test.
      expect(attrs).not.toContain('Secure');
      expect(cookieValue(setCookie)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('stores only a SHA-256 hash of the refresh token, with the configured expiry', async () => {
      const user = await createUser('stored-hash');
      const before = Date.now();

      const { refreshToken } = await loginAs(user.email);

      const byRaw = await prisma.refreshSession.findUnique({
        where: { tokenHash: refreshToken },
      });
      expect(byRaw).toBeNull();
      const session = await sessionFor(refreshToken);
      expect(session).not.toBeNull();
      expect(session?.userId).toBe(user.id);
      expect(session?.familyId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(session?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(session?.revokedAt).toBeNull();
      const lifetime = session!.expiresAt.getTime() - before;
      expect(lifetime).toBeGreaterThan(refreshTtl * 1000 - 5_000);
      expect(lifetime).toBeLessThan(refreshTtl * 1000 + 5_000);
    });

    it('creates a distinct token family for each independent login session', async () => {
      const user = await createUser('distinct-families');

      const deviceA = await loginAs(user.email);
      const deviceB = await loginAs(user.email);

      const sessionA = await sessionFor(deviceA.refreshToken);
      const sessionB = await sessionFor(deviceB.refreshToken);
      expect(sessionA?.familyId).toBeDefined();
      expect(sessionB?.familyId).toBeDefined();
      expect(sessionA?.familyId).not.toBe(sessionB?.familyId);
    });

    it('normalizes the email exactly like registration', async () => {
      const user = await createUser('normalized');

      const response = await login({
        email: `  ${user.email.toUpperCase()}  `,
        password: PASSWORD,
      });

      expect(response.status).toBe(200);
      const claims = await accessTokens.verify(response.body.accessToken);
      expect(claims.sub).toBe(user.id);
      sensitiveValues.add(response.body.accessToken);
      sensitiveValues.add(cookieValue(refreshCookieHeader(response)));
    });

    it('returns an identical generic 401 for a wrong password and an unknown email', async () => {
      const user = await createUser('wrong-pw');
      const sessionsBefore = await prisma.refreshSession.count({
        where: { userId: user.id },
      });

      const wrongPassword = await login({
        email: user.email,
        password: 'WrongPassword123!',
      });
      const unknownEmail = await login({
        email: newEmail('does-not-exist'),
        password: PASSWORD,
      });

      for (const response of [wrongPassword, unknownEmail]) {
        expect(response.status).toBe(401);
        expect(setCookieHeaders(response)).toEqual([]);
        expect(response.text).not.toMatch(
          /accessToken|refresh|argon2|prisma|stack/i,
        );
      }
      expect(wrongPassword.body).toEqual({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Invalid email or password',
      });
      expect(unknownEmail.body).toEqual(wrongPassword.body);
      expect(
        await prisma.refreshSession.count({ where: { userId: user.id } }),
      ).toBe(sessionsBefore);
    });

    it('rejects a password differing only by surrounding whitespace', async () => {
      const user = await createUser('whitespace');

      const response = await login({
        email: user.email,
        password: ` ${PASSWORD}`,
      });

      expect(response.status).toBe(401);
    });

    it.each([
      ['an invalid email', { email: 'nope', password: PASSWORD }],
      ['a missing password', { email: 'user@example.test' }],
      ['an empty password', { email: 'user@example.test', password: '' }],
      ['an empty body', {}],
      [
        'an unexpected property',
        { email: 'user@example.test', password: PASSWORD, admin: true },
      ],
    ])('rejects %s with 400 and no cookie', async (_name, body) => {
      const response = await login(body);

      expect(response.status).toBe(400);
      expect(setCookieHeaders(response)).toEqual([]);
      expect(response.text).not.toContain(PASSWORD);
    });
  });

  describe('POST /auth/refresh', () => {
    it('rotates the refresh token and returns a new access token', async () => {
      const user = await createUser('rotate');
      const first = await loginAs(user.email);

      const response = await refresh(`${COOKIE_NAME}=${first.refreshToken}`);

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({
        accessToken: expect.any(String),
        tokenType: 'Bearer',
        expiresIn: accessTtl,
        user: { id: user.id, role: 'USER' },
      });
      const newSetCookie = refreshCookieHeader(response);
      const newRefreshToken = cookieValue(newSetCookie);
      sensitiveValues.add(newRefreshToken);
      sensitiveValues.add(response.body.accessToken);
      expect(newRefreshToken).not.toBe(first.refreshToken);
      expect(response.text).not.toContain(newRefreshToken);
      const attrs = attributes(newSetCookie);
      expect(attrs).toEqual(
        expect.arrayContaining([
          'HttpOnly',
          'SameSite=Strict',
          `Path=${cookiePath}`,
        ]),
      );

      const claims = await accessTokens.verify(response.body.accessToken);
      expect(claims.sub).toBe(user.id);
      expect(response.body.accessToken).not.toBe(first.accessToken);

      const oldSession = await sessionFor(first.refreshToken);
      const newSession = await sessionFor(newRefreshToken);
      expect(oldSession?.revokedAt).not.toBeNull();
      expect(newSession?.revokedAt).toBeNull();
      expect(newSession?.userId).toBe(user.id);
      expect(newSession?.familyId).toBe(oldSession?.familyId);
    });

    it('allows the rotated token to be used again, chaining rotations within the same family', async () => {
      const user = await createUser('chain');
      const first = await loginAs(user.email);

      const second = await refresh(
        `${COOKIE_NAME}=${first.refreshToken}`,
      ).expect(200);
      const secondToken = cookieValue(refreshCookieHeader(second));
      sensitiveValues.add(secondToken);
      const third = await refresh(`${COOKIE_NAME}=${secondToken}`);

      expect(third.status).toBe(200);
      const thirdToken = cookieValue(refreshCookieHeader(third));
      sensitiveValues.add(thirdToken);

      const s1 = await sessionFor(first.refreshToken);
      const s2 = await sessionFor(secondToken);
      const s3 = await sessionFor(thirdToken);
      expect(s2?.familyId).toBe(s1?.familyId);
      expect(s3?.familyId).toBe(s1?.familyId);
      expect(s1?.revokedAt).not.toBeNull();
      expect(s2?.revokedAt).not.toBeNull();
      expect(s3?.revokedAt).toBeNull();
    });

    it('detects reuse of an already rotated token, revokes its entire family, clears the cookie, and preserves other device sessions', async () => {
      const user = await createUser('reuse');
      const deviceA = await loginAs(user.email);
      const deviceB = await loginAs(user.email);

      // Rotate deviceA twice: T1 -> T2 -> T3.
      const r2 = await refresh(`${COOKIE_NAME}=${deviceA.refreshToken}`).expect(
        200,
      );
      const tokenA2 = cookieValue(refreshCookieHeader(r2));
      sensitiveValues.add(tokenA2);
      sensitiveValues.add(r2.body.accessToken);

      const r3 = await refresh(`${COOKIE_NAME}=${tokenA2}`).expect(200);
      const tokenA3 = cookieValue(refreshCookieHeader(r3));
      sensitiveValues.add(tokenA3);
      sensitiveValues.add(r3.body.accessToken);

      // Replay the oldest revoked ancestor T1.
      const reuse = await refresh(`${COOKIE_NAME}=${deviceA.refreshToken}`);

      expect(reuse.status).toBe(401);
      expect(reuse.body).toEqual({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Invalid or expired refresh token',
      });
      const cleared = refreshCookieHeader(reuse);
      expect(cookieValue(cleared)).toBe('');
      expect(attributes(cleared)).toEqual(
        expect.arrayContaining([
          `Path=${cookiePath}`,
          'HttpOnly',
          'SameSite=Strict',
        ]),
      );

      // Latest descendant T3 in deviceA's family is now revoked and unusable.
      expect((await sessionFor(tokenA3))?.revokedAt).not.toBeNull();
      const attemptWithA3 = await refresh(`${COOKIE_NAME}=${tokenA3}`);
      expect(attemptWithA3.status).toBe(401);

      // Unrelated login session (deviceB) remains active and can still rotate.
      expect((await sessionFor(deviceB.refreshToken))?.revokedAt).toBeNull();
      const bRotated = await refresh(
        `${COOKIE_NAME}=${deviceB.refreshToken}`,
      ).expect(200);
      sensitiveValues.add(cookieValue(refreshCookieHeader(bRotated)));
      sensitiveValues.add(bRotated.body.accessToken);
    });

    it('revokes the active descendant even when the reused predecessor has also passed its own expiresAt', async () => {
      const user = await createUser('reuse-expired-ancestor');
      const familyId = randomUUID();
      const stalePredecessor = await insertSession(user.id, {
        familyId,
        revokedAt: new Date(Date.now() - 120_000),
        expiresAt: new Date(Date.now() - 60_000),
      });
      const activeDescendant = await insertSession(user.id, {
        familyId,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 3_600_000),
      });

      const response = await refresh(`${COOKIE_NAME}=${stalePredecessor}`);

      expect(response.status).toBe(401);
      expect((await sessionFor(activeDescendant))?.revokedAt).not.toBeNull();
    });

    it('cannot create multiple successors under concurrent refreshes and leaves unrelated families intact', async () => {
      const user = await createUser('concurrent');
      const deviceA = await loginAs(user.email);
      const deviceB = await loginAs(user.email);
      const familyA = (await sessionFor(deviceA.refreshToken))!.familyId;

      const responses = await Promise.all(
        Array.from({ length: 6 }, () =>
          refresh(`${COOKIE_NAME}=${deviceA.refreshToken}`),
        ),
      );

      const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
      expect(statuses).toEqual([200, 401, 401, 401, 401, 401]);
      for (const response of responses.filter((r) => r.status === 200)) {
        sensitiveValues.add(cookieValue(refreshCookieHeader(response)));
        sensitiveValues.add(response.body.accessToken);
      }
      // Original session plus at most one created successor in familyA.
      expect(
        await prisma.refreshSession.count({ where: { familyId: familyA } }),
      ).toBe(2);
      // The 5 concurrent replays of the now-revoked token trigger reuse
      // revocation on familyA, leaving zero active sessions in familyA.
      expect(
        await prisma.refreshSession.count({
          where: { familyId: familyA, revokedAt: null },
        }),
      ).toBe(0);
      // Unrelated family on deviceB is completely unaffected.
      expect((await sessionFor(deviceB.refreshToken))?.revokedAt).toBeNull();
    });

    it('leaves zero active sessions in a family when reuse of T1 races concurrently with rotation of T2', async () => {
      const user = await createUser('race-reuse-vs-rotate');
      const { refreshToken: token1 } = await loginAs(user.email);
      const familyId = (await sessionFor(token1))!.familyId;

      const firstRotation = await refresh(`${COOKIE_NAME}=${token1}`).expect(
        200,
      );
      const token2 = cookieValue(refreshCookieHeader(firstRotation));
      sensitiveValues.add(token2);
      sensitiveValues.add(firstRotation.body.accessToken);

      const [legitRotate, attackerReuse] = await Promise.all([
        refresh(`${COOKIE_NAME}=${token2}`),
        refresh(`${COOKIE_NAME}=${token1}`),
      ]);

      for (const res of [legitRotate, attackerReuse]) {
        if (res.status === 200) {
          sensitiveValues.add(cookieValue(refreshCookieHeader(res)));
          sensitiveValues.add(res.body.accessToken);
        }
      }
      expect(attackerReuse.status).toBe(401);
      // Whether T2 rotated before or after T1's reuse check ran, per-family
      // FOR UPDATE serialization ensures no active session survives in familyId.
      expect(
        await prisma.refreshSession.count({
          where: { familyId, revokedAt: null },
        }),
      ).toBe(0);
    });

    it('rejects an expired session without rotating it or affecting other families', async () => {
      const user = await createUser('expired');
      const otherDevice = await loginAs(user.email);
      const token = await insertSession(user.id, {
        expiresAt: new Date(Date.now() - 1_000),
      });

      const response = await refresh(`${COOKIE_NAME}=${token}`);

      expect(response.status).toBe(401);
      expect((await sessionFor(token))?.revokedAt).toBeNull();
      expect(
        (await sessionFor(otherDevice.refreshToken))?.revokedAt,
      ).toBeNull();
      expect(
        await prisma.refreshSession.count({ where: { userId: user.id } }),
      ).toBe(2);
    });

    it('rejects a revoked session', async () => {
      const user = await createUser('revoked');
      const token = await insertSession(user.id, { revokedAt: new Date() });

      const response = await refresh(`${COOKIE_NAME}=${token}`);

      expect(response.status).toBe(401);
      expect(
        await prisma.refreshSession.count({ where: { userId: user.id } }),
      ).toBe(1);
    });

    it('rejects a missing cookie, garbage, and a well-formed but unknown token', async () => {
      const unknown = refreshTokens.generate().token;
      const attempts = [
        refresh(),
        refresh(`${COOKIE_NAME}=garbage`),
        refresh(`${COOKIE_NAME}=`),
        refresh(`${COOKIE_NAME}=${unknown}`),
        refresh(`other=${unknown}`),
      ];

      for (const response of await Promise.all(attempts)) {
        expect(response.status).toBe(401);
        expect(response.body.message).toBe('Invalid or expired refresh token');
        expect(response.text).not.toMatch(/prisma|stack|node_modules/i);
      }
    });

    it('does not accept the refresh token from the request body or the Authorization header', async () => {
      const user = await createUser('body-token');
      const { refreshToken, accessToken } = await loginAs(user.email);

      const viaBody = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken });
      const viaHeader = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(viaBody.status).toBe(401);
      expect(viaHeader.status).toBe(401);
      expect((await sessionFor(refreshToken))?.revokedAt).toBeNull();
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes the session, clears the cookie, and the token stops working', async () => {
      const user = await createUser('logout');
      const { refreshToken } = await loginAs(user.email);

      const response = await logout(`${COOKIE_NAME}=${refreshToken}`);

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect((await sessionFor(refreshToken))?.revokedAt).not.toBeNull();

      const cleared = refreshCookieHeader(response);
      expect(cookieValue(cleared)).toBe('');
      const attrs = attributes(cleared);
      // Same attributes as when it was set, so the browser matches the cookie.
      expect(attrs).toEqual(
        expect.arrayContaining([
          `Path=${cookiePath}`,
          'HttpOnly',
          'SameSite=Strict',
        ]),
      );
      expect(
        attrs.some(
          (a) => a === 'Max-Age=0' || a.startsWith('Expires=Thu, 01 Jan 1970'),
        ),
      ).toBe(true);

      const afterLogout = await refresh(`${COOKIE_NAME}=${refreshToken}`);
      expect(afterLogout.status).toBe(401);
    });

    it('revokes only the presented family’s active session (including after rotation), leaving other families active', async () => {
      const user = await createUser('multi-device');
      const deviceA = await loginAs(user.email);
      const deviceB = await loginAs(user.email);
      const familyA = (await sessionFor(deviceA.refreshToken))!.familyId;

      const rotatedA = await refresh(
        `${COOKIE_NAME}=${deviceA.refreshToken}`,
      ).expect(200);
      const tokenA2 = cookieValue(refreshCookieHeader(rotatedA));
      sensitiveValues.add(tokenA2);
      sensitiveValues.add(rotatedA.body.accessToken);

      await logout(`${COOKIE_NAME}=${tokenA2}`).expect(204);

      expect(
        await prisma.refreshSession.count({
          where: { familyId: familyA, revokedAt: null },
        }),
      ).toBe(0);
      expect((await sessionFor(deviceB.refreshToken))?.revokedAt).toBeNull();
      const bRefresh = await refresh(
        `${COOKIE_NAME}=${deviceB.refreshToken}`,
      ).expect(200);
      sensitiveValues.add(cookieValue(refreshCookieHeader(bRefresh)));
      sensitiveValues.add(bRefresh.body.accessToken);
    });

    it.each([
      ['no cookie', undefined],
      ['a garbage cookie', `${COOKIE_NAME}=garbage`],
      ['an empty cookie', `${COOKIE_NAME}=`],
      ['an unknown but well-formed token', `${COOKIE_NAME}=${'A'.repeat(43)}`],
    ])('is safe to call with %s', async (_name, cookie) => {
      const response = await logout(cookie);

      expect(response.status).toBe(204);
      expect(cookieValue(refreshCookieHeader(response))).toBe('');
    });

    it('is idempotent for an already revoked session', async () => {
      const user = await createUser('idempotent');
      const { refreshToken } = await loginAs(user.email);
      await logout(`${COOKIE_NAME}=${refreshToken}`).expect(204);
      const revokedAt = (await sessionFor(refreshToken))!.revokedAt;

      const second = await logout(`${COOKIE_NAME}=${refreshToken}`);

      expect(second.status).toBe(204);
      expect((await sessionFor(refreshToken))!.revokedAt).toEqual(revokedAt);
    });
  });

  describe('secret hygiene', () => {
    it('never wrote any token to stdout/stderr (logs)', () => {
      expect(sensitiveValues.size).toBeGreaterThan(10);
      const output = capturedOutput.join('');
      for (const value of sensitiveValues) {
        expect(output.includes(value)).toBe(false);
      }
      expect(output).not.toContain(PASSWORD);
      expect(output).not.toContain(passwordHash);
    });
  });
});
