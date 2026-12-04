import {
  ConflictException,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { AccessTokenService } from './access-token.service.js';
import type { AuthSettings } from './auth-settings.js';
import { AuthService } from './auth.service.js';
import type { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';

const PASSWORD = 'StrongPassword123!';
const PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA';

describe('AuthService', () => {
  const createdAt = new Date('2026-11-28T10:00:00.000Z');
  const createdUser = {
    id: '0192f5a0-0000-7000-8000-000000000001',
    email: 'user@example.com',
    createdAt,
  };

  const refreshTokens = new RefreshTokenService();
  const refreshTtlSeconds = 7 * 24 * 60 * 60;

  let prisma: {
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      findUniqueOrThrow: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    refreshSession: {
      findUnique: ReturnType<typeof vi.fn>;
      findUniqueOrThrow: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
    $queryRaw: ReturnType<typeof vi.fn>;
    $transaction: ReturnType<typeof vi.fn>;
  };
  let passwords: {
    hash: ReturnType<typeof vi.fn>;
    verify: ReturnType<typeof vi.fn>;
  };
  let accessTokens: { issue: ReturnType<typeof vi.fn> };
  let service: AuthService;

  const existingFamilyId = '0192f5a0-0000-7000-8000-000000000099';
  const existingSessionId = '0192f5a0-0000-7000-8000-000000000055';

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ role: 'USER' }),
        create: vi.fn().mockResolvedValue(createdUser),
      },
      refreshSession: {
        findUnique: vi.fn().mockResolvedValue({
          id: existingSessionId,
          userId: createdUser.id,
          familyId: existingFamilyId,
        }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          revokedAt: null,
          expiresAt: new Date(Date.now() + 3_600_000),
        }),
        create: vi.fn().mockResolvedValue({ id: 'session-id' }),
        update: vi.fn().mockResolvedValue({ id: existingSessionId }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
      $transaction: vi.fn(),
    };
    // The transaction callback receives the same mocked delegates.
    prisma.$transaction.mockImplementation((callback) => callback(prisma));
    passwords = {
      hash: vi.fn().mockResolvedValue(PASSWORD_HASH),
      verify: vi.fn().mockResolvedValue(true),
    };
    accessTokens = {
      issue: vi
        .fn()
        .mockResolvedValue({ token: 'access.jwt.token', expiresIn: 900 }),
    };
    service = new AuthService(
      prisma as unknown as PrismaService,
      passwords as unknown as PasswordService,
      accessTokens as unknown as AccessTokenService,
      refreshTokens,
      { refreshTokenTtlSeconds: refreshTtlSeconds } as AuthSettings,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('register', () => {
    beforeEach(() => {
      prisma.user.create.mockResolvedValue({
        id: createdUser.id,
        role: 'USER',
      });
    });

    it('hashes the password, creates the user, and issues a session', async () => {
      const result = await service.register({
        email: 'user@example.com',
        password: PASSWORD,
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'user@example.com' },
        select: { id: true },
      });
      expect(passwords.hash).toHaveBeenCalledWith(PASSWORD);
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: 'user@example.com',
          passwordHash: PASSWORD_HASH,
          role: 'USER',
        },
        select: { id: true, role: true },
      });
      expect(prisma.refreshSession.create).toHaveBeenCalled();
      expect(accessTokens.issue).toHaveBeenCalledWith(createdUser.id, 'USER');
      expect(result.accessToken).toBe('access.jwt.token');
      expect(result.user).toEqual({ id: createdUser.id, role: 'USER' });
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it('never accepts a role from the registration payload', async () => {
      await service.register({
        email: 'user@example.com',
        password: PASSWORD,
      });

      const { data } = prisma.user.create.mock.calls[0][0];
      expect(data.role).toBe('USER');
      expect(Object.keys(data).sort()).toEqual([
        'email',
        'passwordHash',
        'role',
      ]);
    });

    it('never stores the plaintext password', async () => {
      await service.register({ email: 'user@example.com', password: PASSWORD });

      const { data } = prisma.user.create.mock.calls[0][0];
      expect(JSON.stringify(data)).not.toContain(PASSWORD);
    });

    it('never returns the passwordHash, even if persistence leaks it', async () => {
      prisma.user.create.mockResolvedValue({
        id: createdUser.id,
        role: 'USER',
        passwordHash: PASSWORD_HASH,
      });

      const result = await service.register({
        email: 'user@example.com',
        password: PASSWORD,
      });

      expect(result).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(result)).not.toContain(PASSWORD_HASH);
      expect(result.user).toEqual({ id: createdUser.id, role: 'USER' });
    });

    it('throws ConflictException when the email already exists', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: createdUser.id });

      await expect(
        service.register({ email: 'user@example.com', password: PASSWORD }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(passwords.hash).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('maps a concurrent unique-constraint violation (P2002) to ConflictException', async () => {
      prisma.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError(
          'Unique constraint failed on the fields: (`email`)',
          { code: 'P2002', clientVersion: 'test', meta: { target: ['email'] } },
        ),
      );

      const attempt = service.register({
        email: 'user@example.com',
        password: PASSWORD,
      });

      await expect(attempt).rejects.toBeInstanceOf(ConflictException);
      await expect(attempt).rejects.toMatchObject({
        message: 'An account with this email already exists',
      });
    });

    it('hides and does not log database details of unexpected persistence errors', async () => {
      const logError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      prisma.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError(
          `connection details and ${PASSWORD_HASH}`,
          { code: 'P1001', clientVersion: 'test' },
        ),
      );

      const attempt = service.register({
        email: 'user@example.com',
        password: PASSWORD,
      });

      await expect(attempt).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
      await expect(attempt).rejects.toMatchObject({
        message: 'Registration failed',
      });
      expect(logError).toHaveBeenCalled();
      const logged = JSON.stringify(logError.mock.calls);
      expect(logged).not.toContain(PASSWORD_HASH);
      expect(logged).not.toContain(PASSWORD);
      expect(logged).not.toContain('connection details');
    });

    it('does not swallow failures of the existing-user lookup', async () => {
      prisma.user.findUnique.mockRejectedValue(new Error('db down'));

      await expect(
        service.register({ email: 'user@example.com', password: PASSWORD }),
      ).rejects.toThrow('db down');
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    const storedUser = {
      id: createdUser.id,
      passwordHash: PASSWORD_HASH,
      role: 'USER' as const,
    };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(storedUser);
    });

    it('verifies the password and returns an access token plus a new refresh token', async () => {
      const before = Date.now();

      const session = await service.login({
        email: 'user@example.com',
        password: PASSWORD,
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'user@example.com' },
        select: { id: true, passwordHash: true, role: true },
      });
      expect(passwords.verify).toHaveBeenCalledWith(PASSWORD_HASH, PASSWORD);
      expect(accessTokens.issue).toHaveBeenCalledWith(createdUser.id, 'USER');
      expect(session.accessToken).toBe('access.jwt.token');
      expect(session.expiresIn).toBe(900);
      expect(session.user).toEqual({ id: createdUser.id, role: 'USER' });
      expect(refreshTokens.isWellFormed(session.refreshToken)).toBe(true);
      expect(session.refreshTokenExpiresAt.getTime()).toBeGreaterThanOrEqual(
        before + refreshTtlSeconds * 1000,
      );
    });

    it('stores only the hash of the refresh token and assigns a new token family', async () => {
      const session = await service.login({
        email: 'user@example.com',
        password: PASSWORD,
      });

      const { data } = prisma.refreshSession.create.mock.calls[0][0];
      expect(data.userId).toBe(createdUser.id);
      expect(data.familyId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(data.tokenHash).toBe(refreshTokens.hash(session.refreshToken));
      expect(JSON.stringify(data)).not.toContain(session.refreshToken);
      expect(data.expiresAt).toBe(session.refreshTokenExpiresAt);
    });

    it('creates a distinct token family for each independent login', async () => {
      await service.login({ email: 'user@example.com', password: PASSWORD });
      await service.login({ email: 'user@example.com', password: PASSWORD });

      const firstFamily =
        prisma.refreshSession.create.mock.calls[0][0].data.familyId;
      const secondFamily =
        prisma.refreshSession.create.mock.calls[1][0].data.familyId;
      expect(firstFamily).not.toBe(secondFamily);
    });

    it('rejects a wrong password with a generic 401 and creates no session', async () => {
      passwords.verify.mockResolvedValue(false);

      const attempt = service.login({
        email: 'user@example.com',
        password: 'WrongPassword123!',
      });

      await expect(attempt).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(attempt).rejects.toMatchObject({
        message: 'Invalid email or password',
      });
      expect(prisma.refreshSession.create).not.toHaveBeenCalled();
      expect(accessTokens.issue).not.toHaveBeenCalled();
    });

    it('rejects an unknown email with the identical error, still running a verification', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      passwords.verify.mockResolvedValue(false);

      const attempt = service.login({
        email: 'nobody@example.com',
        password: PASSWORD,
      });

      await expect(attempt).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(attempt).rejects.toMatchObject({
        message: 'Invalid email or password',
      });
      expect(passwords.verify).toHaveBeenCalledWith(null, PASSWORD);
      expect(prisma.refreshSession.create).not.toHaveBeenCalled();
    });

    it('rejects an unknown email even if verification wrongly reports success', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      passwords.verify.mockResolvedValue(true);

      await expect(
        service.login({ email: 'nobody@example.com', password: PASSWORD }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('does not expose hashes or the password in the returned session', async () => {
      const session = await service.login({
        email: 'user@example.com',
        password: PASSWORD,
      });

      const serialized = JSON.stringify(session);
      expect(serialized).not.toContain(PASSWORD_HASH);
      expect(serialized).not.toContain(
        refreshTokens.hash(session.refreshToken),
      );
      expect(serialized).not.toContain(PASSWORD);
    });
  });

  describe('refresh', () => {
    const presented = refreshTokens.generate();

    it('locks the family, revokes the presented session, and creates a successor in the same family', async () => {
      const session = await service.refresh(presented.token);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.refreshSession.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: presented.tokenHash },
        select: { id: true, userId: true, familyId: true },
      });
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(prisma.refreshSession.update).toHaveBeenCalledWith({
        where: { id: existingSessionId },
        data: { revokedAt: expect.any(Date) },
        select: { id: true },
      });
      expect(prisma.refreshSession.updateMany).not.toHaveBeenCalled();

      const { data } = prisma.refreshSession.create.mock.calls[0][0];
      expect(data.userId).toBe(createdUser.id);
      expect(data.familyId).toBe(existingFamilyId);
      expect(data.tokenHash).toBe(refreshTokens.hash(session.refreshToken));
      expect(data.tokenHash).not.toBe(presented.tokenHash);
      expect(JSON.stringify(data)).not.toContain(session.refreshToken);
      expect(session.refreshToken).not.toBe(presented.token);
      expect(prisma.user.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: createdUser.id },
        select: { role: true },
      });
      expect(accessTokens.issue).toHaveBeenCalledWith(createdUser.id, 'USER');
      expect(session.accessToken).toBe('access.jwt.token');
    });

    it('rejects an unknown token with a generic 401 and revokes nothing', async () => {
      prisma.refreshSession.findUnique.mockResolvedValue(null);

      const attempt = service.refresh(presented.token);

      await expect(attempt).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(attempt).rejects.toMatchObject({
        message: 'Invalid or expired refresh token',
      });
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(prisma.refreshSession.update).not.toHaveBeenCalled();
      expect(prisma.refreshSession.updateMany).not.toHaveBeenCalled();
      expect(prisma.refreshSession.create).not.toHaveBeenCalled();
      expect(accessTokens.issue).not.toHaveBeenCalled();
    });

    it('rejects an expired unrevoked session without revoking or rotating it', async () => {
      prisma.refreshSession.findUniqueOrThrow.mockResolvedValue({
        revokedAt: null,
        expiresAt: new Date(Date.now() - 1_000),
      });

      const attempt = service.refresh(presented.token);

      await expect(attempt).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(attempt).rejects.toMatchObject({
        message: 'Invalid or expired refresh token',
      });
      expect(prisma.refreshSession.update).not.toHaveBeenCalled();
      expect(prisma.refreshSession.updateMany).not.toHaveBeenCalled();
      expect(prisma.refreshSession.create).not.toHaveBeenCalled();
      expect(accessTokens.issue).not.toHaveBeenCalled();
    });

    it('detects reuse of a revoked token, commits revocation of its entire family, and throws the generic 401', async () => {
      const logWarn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      // Even if the reused predecessor's own expiresAt has already passed,
      // revokedAt !== null proves reuse while a newer rotated sibling may live.
      prisma.refreshSession.findUniqueOrThrow.mockResolvedValue({
        revokedAt: new Date('2026-11-28T09:00:00.000Z'),
        expiresAt: new Date(Date.now() - 60_000),
      });

      let transactionCommitted = false;
      prisma.$transaction.mockImplementation(async (callback) => {
        const result = await callback(prisma);
        transactionCommitted = true;
        return result;
      });

      const attempt = service.refresh(presented.token);

      await expect(attempt).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(attempt).rejects.toMatchObject({
        message: 'Invalid or expired refresh token',
      });
      expect(transactionCommitted).toBe(true);
      expect(prisma.refreshSession.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.refreshSession.updateMany).toHaveBeenCalledWith({
        where: { familyId: existingFamilyId, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(prisma.refreshSession.update).not.toHaveBeenCalled();
      expect(prisma.refreshSession.create).not.toHaveBeenCalled();
      expect(accessTokens.issue).not.toHaveBeenCalled();

      expect(logWarn).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(logWarn.mock.calls);
      expect(logged).toContain(existingFamilyId);
      expect(logged).not.toContain(presented.token);
      expect(logged).not.toContain(presented.tokenHash);
    });

    it('rejects malformed tokens without touching the database', async () => {
      for (const token of ['', 'short', 'x'.repeat(500), ' '.repeat(43)]) {
        await expect(service.refresh(token)).rejects.toBeInstanceOf(
          UnauthorizedException,
        );
      }
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('creates at most one successor under concurrent redemptions and revokes the family on the replayed losers', async () => {
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      // Models PostgreSQL's per-family FOR UPDATE lock: transactions on the
      // same family execute serially once the row lock is acquired.
      let revokedAt: Date | null = null;
      let lock = Promise.resolve();
      prisma.$transaction.mockImplementation((callback) => {
        const next = lock.then(() => callback(prisma));
        lock = next.then(
          () => undefined,
          () => undefined,
        );
        return next;
      });
      prisma.refreshSession.findUniqueOrThrow.mockImplementation(async () => ({
        revokedAt,
        expiresAt: new Date(Date.now() + 3_600_000),
      }));
      prisma.refreshSession.update.mockImplementation(async ({ data }) => {
        revokedAt = data.revokedAt;
        return { id: existingSessionId };
      });

      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () => service.refresh(presented.token)),
      );

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(4);
      expect(prisma.refreshSession.create).toHaveBeenCalledTimes(1);
      expect(prisma.refreshSession.updateMany).toHaveBeenCalledWith({
        where: { familyId: existingFamilyId, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('logout', () => {
    it('revokes the active session of the token', async () => {
      const { token, tokenHash } = refreshTokens.generate();

      await service.logout(token);

      expect(prisma.refreshSession.updateMany).toHaveBeenCalledWith({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it.each([undefined, '', 'not-a-valid-token'])(
      'is a silent no-op for %j',
      async (token) => {
        await expect(service.logout(token)).resolves.toBeUndefined();
        expect(prisma.refreshSession.updateMany).not.toHaveBeenCalled();
      },
    );

    it('succeeds when the session does not exist', async () => {
      prisma.refreshSession.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.logout(refreshTokens.generate().token),
      ).resolves.toBeUndefined();
    });
  });
});
