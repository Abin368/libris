import { randomUUID } from 'node:crypto';

import { Controller, Get, Post } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from './../src/app.module.js';
import { PrismaClient } from './../src/generated/prisma/client.js';
import { AuthSettings } from './../src/auth/auth-settings.js';
import { CurrentUser } from './../src/auth/current-user.decorator.js';
import type { AuthenticatedUser } from './../src/auth/authenticated-user.js';
import { Public } from './../src/auth/public.decorator.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { e2eKeys } from './support/e2e-keys.js';
import {
  generateTestKeyPair,
  signHs256Token,
  signTestToken,
  TEST_USER_ID,
  unsignedToken,
} from './support/jwt-test-keys.js';

// Test-only routes. Book Catalog Service has no business endpoints yet, so
// these stand in for "any route a future feature adds" and prove the global
// guard protects it by default. They exist only in this test module.
@Controller('__test')
class ProbeController {
  @Get('protected')
  protectedRoute(@CurrentUser() user: AuthenticatedUser) {
    return { id: user.id, role: user.role };
  }

  @Post('protected')
  protectedWrite(@CurrentUser() user: AuthenticatedUser) {
    return { id: user.id, role: user.role };
  }

  @Public()
  @Get('public')
  publicRoute() {
    return { open: true };
  }
}

// No database: Prisma `$connect` is stubbed so the app can boot without book_db.
describe('AccessTokenGuard (e2e)', () => {
  const REJECTION = {
    statusCode: 401,
    error: 'Unauthorized',
    message: 'Invalid or missing access token',
  };

  let app: NestFastifyApplication;
  let settings: AuthSettings;
  const other = generateTestKeyPair();
  const capturedOutput: string[] = [];
  const tokensSeen = new Set<string>();

  const sign = (options?: Parameters<typeof signTestToken>[1]) => {
    const token = signTestToken(e2eKeys.privateKey, options);
    tokensSeen.add(token);
    return token;
  };

  const protectedGet = (authorization?: string) => {
    const req = request(app.getHttpServer()).get('/__test/protected');
    return authorization === undefined
      ? req
      : req.set('Authorization', authorization);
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

    vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue(undefined);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    settings = app.get(AuthSettings);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  it('boots with the issuer, audience and public key from the environment', () => {
    expect(settings.jwtIssuer).toBe('libris-auth');
    expect(settings.jwtAudience).toBe('libris-api');
    expect(settings.jwtPublicKey.equals(e2eKeys.publicKey)).toBe(true);
  });

  describe('protected routes', () => {
    it('accepts a valid ES256 token and exposes the verified UUID', async () => {
      const response = await protectedGet(`Bearer ${sign()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ id: TEST_USER_ID, role: 'USER' });
    });

    it('accepts the Bearer scheme case-insensitively', async () => {
      const response = await protectedGet(`bearer ${sign()}`);

      expect(response.status).toBe(200);
    });

    it('protects every method, not just GET', async () => {
      const without = await request(app.getHttpServer()).post(
        '/__test/protected',
      );
      const withToken = await request(app.getHttpServer())
        .post('/__test/protected')
        .set('Authorization', `Bearer ${sign()}`);

      expect(without.status).toBe(401);
      expect(without.body).toEqual(REJECTION);
      expect(withToken.status).toBe(201);
      expect(withToken.body).toEqual({ id: TEST_USER_ID, role: 'USER' });
    });

    it('rejects a missing token', async () => {
      const response = await protectedGet();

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
    ])('rejects a malformed Bearer header: %s', async (_name, header) => {
      const response = await protectedGet(header);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects an expired token', async () => {
      const response = await protectedGet(`Bearer ${sign({ expiresIn: -10 })}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects a token without an expiry', async () => {
      const response = await protectedGet(
        `Bearer ${sign({ expiresIn: null })}`,
      );

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects a token signed with a different key', async () => {
      const token = signTestToken(other.privateKey);
      tokensSeen.add(token);

      const response = await protectedGet(`Bearer ${token}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects a token whose payload was altered after signing', async () => {
      const [header, , signature] = sign().split('.');
      const payload = Buffer.from(
        JSON.stringify({
          sub: randomUUID(),
          iss: settings.jwtIssuer,
          aud: settings.jwtAudience,
          exp: 4_102_444_800,
        }),
      ).toString('base64url');

      const response = await protectedGet(
        `Bearer ${header}.${payload}.${signature}`,
      );

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects HS256 tokens, including one keyed with the public key', async () => {
      const tokens = [
        signHs256Token('a-shared-secret-of-some-length'),
        signHs256Token(e2eKeys.publicKeyPem),
      ];

      for (const token of tokens) {
        tokensSeen.add(token);
        const response = await protectedGet(`Bearer ${token}`);
        expect(response.status).toBe(401);
        expect(response.body).toEqual(REJECTION);
      }
    });

    it('rejects an unsigned (alg none) token', async () => {
      const response = await protectedGet(`Bearer ${unsignedToken()}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('rejects a wrong issuer and a wrong audience', async () => {
      for (const options of [
        { issuer: 'wrong-issuer' },
        { audience: 'wrong-audience' },
      ]) {
        const response = await protectedGet(`Bearer ${sign(options)}`);
        expect(response.status).toBe(401);
        expect(response.body).toEqual(REJECTION);
      }
    });

    it('rejects a missing subject and non-UUID subjects', async () => {
      for (const subject of [null, 'attacker', '123', 'not-a-uuid']) {
        const response = await protectedGet(`Bearer ${sign({ subject })}`);
        expect(response.status).toBe(401);
        expect(response.body).toEqual(REJECTION);
      }
    });

    it('identifies the caller by the token, never by spoofed headers', async () => {
      const response = await protectedGet(`Bearer ${sign()}`)
        .set('X-User-Id', 'attacker')
        .set('X-User', 'attacker')
        .set('X-Auth-User-Id', 'attacker')
        .set('X-Forwarded-User', 'attacker')
        .set('X-Authenticated-User-Id', randomUUID());

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ id: TEST_USER_ID, role: 'USER' });
    });

    it('does not authenticate from spoofed identity headers alone', async () => {
      const response = await request(app.getHttpServer())
        .get('/__test/protected')
        .set('X-User-Id', TEST_USER_ID)
        .set('X-Auth-User-Id', TEST_USER_ID)
        .set('X-Forwarded-User', TEST_USER_ID);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(REJECTION);
    });

    it('ignores identity supplied via query, body or cookies', async () => {
      const attacker = randomUUID();

      const response = await request(app.getHttpServer())
        .post('/__test/protected')
        .query({ userId: attacker, id: attacker, sub: attacker })
        .set('Authorization', `Bearer ${sign()}`)
        .set('Cookie', `userId=${attacker}; sub=${attacker}`)
        .send({ userId: attacker, id: attacker, sub: attacker });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({ id: TEST_USER_ID, role: 'USER' });
    });

    it('does not authenticate from identity in query, body or cookies alone', async () => {
      const attacker = randomUUID();

      const viaQuery = await request(app.getHttpServer())
        .get('/__test/protected')
        .query({ userId: attacker, id: attacker, sub: attacker });
      const viaBody = await request(app.getHttpServer())
        .post('/__test/protected')
        .send({ userId: attacker, id: attacker, sub: attacker });
      const viaCookie = await request(app.getHttpServer())
        .get('/__test/protected')
        .set('Cookie', `userId=${attacker}; sub=${attacker}`);

      for (const response of [viaQuery, viaBody, viaCookie]) {
        expect(response.status).toBe(401);
        expect(response.body).toEqual(REJECTION);
      }
    });

    it('does not accept the token from a query parameter, body or cookie', async () => {
      const token = sign();

      const viaQuery = await request(app.getHttpServer())
        .get('/__test/protected')
        .query({ access_token: token });
      const viaBody = await request(app.getHttpServer())
        .post('/__test/protected')
        .send({ access_token: token });
      const viaCookie = await request(app.getHttpServer())
        .get('/__test/protected')
        .set('Cookie', `access_token=${token}`);

      for (const response of [viaQuery, viaBody, viaCookie]) {
        expect(response.status).toBe(401);
        expect(response.body).toEqual(REJECTION);
      }
    });

    it('does not reveal why a token was rejected', async () => {
      const bodies: unknown[] = [];
      const headers = [
        undefined,
        'Bearer not-a-jwt',
        `Bearer ${sign({ expiresIn: -10 })}`,
        `Bearer ${sign({ audience: 'wrong-audience' })}`,
        `Bearer ${sign({ subject: 'nope' })}`,
      ];

      for (const header of headers) {
        const response = await protectedGet(header);
        bodies.push(response.body);
      }

      expect(bodies).toHaveLength(headers.length);
      for (const body of bodies) {
        expect(body).toEqual(REJECTION);
      }
    });
  });

  describe('@Public() routes', () => {
    it('are reachable without a token', async () => {
      const response = await request(app.getHttpServer()).get('/__test/public');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ open: true });
    });

    it('ignore an invalid Authorization header instead of rejecting it', async () => {
      const response = await request(app.getHttpServer())
        .get('/__test/public')
        .set('Authorization', 'Bearer not-a-jwt');

      expect(response.status).toBe(200);
    });
  });

  describe('GET /health', () => {
    let queries: ReturnType<typeof vi.spyOn>[];

    beforeAll(() => {
      const prisma = app.get(PrismaService);
      queries = [
        vi.spyOn(prisma, '$queryRaw'),
        vi.spyOn(prisma, '$queryRawUnsafe'),
        vi.spyOn(prisma, '$executeRaw'),
        vi.spyOn(prisma, '$executeRawUnsafe'),
        vi.spyOn(prisma, '$transaction'),
      ];
    });

    it('stays public: works without an Authorization header', async () => {
      const response = await request(app.getHttpServer()).get('/health');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: 'ok',
        service: 'book-catalog-service',
      });
    });

    it('works with an invalid Authorization header too', async () => {
      const response = await request(app.getHttpServer())
        .get('/health')
        .set('Authorization', 'Bearer not-a-jwt');

      expect(response.status).toBe(200);
    });

    it('does not query the database', async () => {
      await request(app.getHttpServer()).get('/health').expect(200);

      for (const spy of queries) {
        expect(spy).not.toHaveBeenCalled();
      }
    });
  });

  describe('secret hygiene', () => {
    it('never wrote a token or key material to stdout/stderr (logs)', () => {
      expect(tokensSeen.size).toBeGreaterThan(5);
      const output = capturedOutput.join('');
      for (const token of tokensSeen) {
        expect(output.includes(token)).toBe(false);
      }
      const keyBody = e2eKeys.publicKeyPem.split('\n')[1];
      expect(output).not.toContain(keyBody);
    });
  });
});
