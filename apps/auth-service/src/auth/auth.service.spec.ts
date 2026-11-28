import {
  ConflictException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import type { PasswordService } from './password.service.js';

const PASSWORD = 'StrongPassword123!';
const PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA';

describe('AuthService', () => {
  const createdAt = new Date('2026-11-28T10:00:00.000Z');
  const createdUser = {
    id: '0192f5a0-0000-7000-8000-000000000001',
    email: 'user@example.com',
    createdAt,
  };

  let prisma: {
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
  };
  let passwords: { hash: ReturnType<typeof vi.fn> };
  let service: AuthService;

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(createdUser),
      },
    };
    passwords = { hash: vi.fn().mockResolvedValue(PASSWORD_HASH) };
    service = new AuthService(
      prisma as unknown as PrismaService,
      passwords as unknown as PasswordService,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('register', () => {
    it('hashes the password and creates the user', async () => {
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
        data: { email: 'user@example.com', passwordHash: PASSWORD_HASH },
        select: { id: true, email: true, createdAt: true },
      });
      expect(result).toEqual(createdUser);
    });

    it('never stores the plaintext password', async () => {
      await service.register({ email: 'user@example.com', password: PASSWORD });

      const { data } = prisma.user.create.mock.calls[0][0];
      expect(JSON.stringify(data)).not.toContain(PASSWORD);
    });

    it('never returns the passwordHash, even if persistence leaks it', async () => {
      prisma.user.create.mockResolvedValue({
        ...createdUser,
        passwordHash: PASSWORD_HASH,
      });

      const result = await service.register({
        email: 'user@example.com',
        password: PASSWORD,
      });

      expect(result).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(result)).not.toContain(PASSWORD_HASH);
      expect(Object.keys(result).sort()).toEqual(['createdAt', 'email', 'id']);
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
});
