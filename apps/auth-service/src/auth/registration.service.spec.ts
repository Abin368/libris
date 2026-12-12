import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
} from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service.js';
import type { EmailService } from '../email/email.service.js';
import type { AccessTokenService } from './access-token.service.js';
import type { AuthSettings } from './auth-settings.js';
import { OtpService } from './otp.service.js';
import type { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import { RegistrationService } from './registration.service.js';

describe('RegistrationService', () => {
  const settings = {
    otpHashPepper: 'unit-test-otp-pepper-32chars-min!!',
    passwordResetOtpTtlSeconds: 300,
    passwordResetResendCooldownSeconds: 60,
    passwordResetMaxAttempts: 5,
    passwordResetMaxRequestsPerEmail: 5,
    passwordResetMaxRequestsPerIp: 20,
    passwordResetRequestWindowSeconds: 3600,
    refreshTokenTtlSeconds: 604_800,
  } as AuthSettings;

  const otpService = new OtpService(settings);
  const refreshTokens = new RefreshTokenService();
  const fixedOtp = '123456';
  const PASSWORD = 'StrongPassword123!';
  const PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA';

  let prisma: {
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    registrationChallenge: {
      create: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
    };
    refreshSession: { create: ReturnType<typeof vi.fn> };
    $queryRaw: ReturnType<typeof vi.fn>;
    $transaction: ReturnType<typeof vi.fn>;
  };
  let email: { sendRegistrationOtp: ReturnType<typeof vi.fn> };
  let passwords: { hash: ReturnType<typeof vi.fn> };
  let accessTokens: { issue: ReturnType<typeof vi.fn> };
  let outboxWriter: { enqueue: ReturnType<typeof vi.fn> };
  let service: RegistrationService;

  beforeEach(() => {
    vi.spyOn(otpService, 'generate').mockReturnValue(fixedOtp);
    prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'user-1', role: 'USER' }),
      },
      registrationChallenge: {
        create: vi.fn().mockResolvedValue({ id: 'challenge-1' }),
        findUnique: vi.fn(),
        update: vi.fn().mockResolvedValue({ id: 'challenge-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        count: vi.fn().mockResolvedValue(0),
      },
      refreshSession: {
        create: vi.fn().mockResolvedValue({ id: 'session-1' }),
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
      $transaction: vi.fn(),
    };
    prisma.$transaction.mockImplementation(async (callback) =>
      callback(prisma),
    );
    email = {
      sendRegistrationOtp: vi.fn().mockResolvedValue(undefined),
    };
    passwords = {
      hash: vi.fn().mockResolvedValue(PASSWORD_HASH),
    };
    accessTokens = {
      issue: vi
        .fn()
        .mockResolvedValue({ token: 'access.jwt.token', expiresIn: 900 }),
    };
    outboxWriter = {
      enqueue: vi.fn().mockResolvedValue({ id: 'outbox-1' }),
    };
    service = new RegistrationService(
      prisma as unknown as PrismaService,
      otpService,
      passwords as unknown as PasswordService,
      email as unknown as EmailService,
      accessTokens as unknown as AccessTokenService,
      refreshTokens,
      settings,
      outboxWriter as never,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hashes the password, stores only the OTP hash, and emails the OTP', async () => {
    const result = await service.start(
      { email: 'user@example.com', password: PASSWORD },
      '127.0.0.1',
    );

    expect(result.challengeId).toBe('challenge-1');
    expect(result.expiresIn).toBe(300);
    expect(passwords.hash).toHaveBeenCalledWith(PASSWORD);
    expect(email.sendRegistrationOtp).toHaveBeenCalledWith(
      'user@example.com',
      fixedOtp,
    );
    const createData = prisma.registrationChallenge.create.mock.calls[0][0]
      .data as {
      otpHash: string;
      passwordHash: string;
      email: string;
    };
    expect(createData.email).toBe('user@example.com');
    expect(createData.passwordHash).toBe(PASSWORD_HASH);
    expect(createData.otpHash).toBe(otpService.hash(fixedOtp));
    expect(createData.otpHash).not.toBe(fixedOtp);
    expect(JSON.stringify(createData)).not.toContain(PASSWORD);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('rejects when the email is already registered', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });

    await expect(
      service.start(
        { email: 'user@example.com', password: PASSWORD },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.registrationChallenge.create).not.toHaveBeenCalled();
    expect(email.sendRegistrationOtp).not.toHaveBeenCalled();
  });

  it('fails when the verification email cannot be delivered', async () => {
    email.sendRegistrationOtp.mockRejectedValue(new Error('smtp down'));

    await expect(
      service.start(
        { email: 'user@example.com', password: PASSWORD },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('rejects resend while the cooldown is active', async () => {
    prisma.registrationChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      email: 'user@example.com',
      consumedAt: null,
      lastSentAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      service.resendOtp('challenge-1', '127.0.0.1'),
    ).rejects.toBeInstanceOf(HttpException);
    expect(email.sendRegistrationOtp).not.toHaveBeenCalled();
  });

  it('rejects invalid OTP and increments attempts', async () => {
    prisma.registrationChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      email: 'user@example.com',
      passwordHash: PASSWORD_HASH,
      otpHash: otpService.hash(fixedOtp),
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      attemptCount: 0,
      maxAttempts: 5,
    });

    await expect(
      service.verifyOtp('challenge-1', '000000'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.registrationChallenge.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { attemptCount: { increment: 1 } },
      }),
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('creates a verified user and session after a valid OTP', async () => {
    prisma.registrationChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      email: 'user@example.com',
      passwordHash: PASSWORD_HASH,
      otpHash: otpService.hash(fixedOtp),
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      attemptCount: 0,
      maxAttempts: 5,
    });

    const result = await service.verifyOtp('challenge-1', fixedOtp);

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'user@example.com',
          passwordHash: PASSWORD_HASH,
          role: 'USER',
          emailVerifiedAt: expect.any(Date),
        }),
      }),
    );
    expect(prisma.refreshSession.create).toHaveBeenCalled();
    expect(accessTokens.issue).toHaveBeenCalledWith('user-1', 'USER');
    expect(result.accessToken).toBe('access.jwt.token');
    expect(result.user).toEqual({ id: 'user-1', role: 'USER' });
    expect(JSON.stringify(result)).not.toContain(PASSWORD_HASH);
  });

  it('rate-limits registration starts per email', async () => {
    prisma.registrationChallenge.count.mockResolvedValue(5);

    await expect(
      service.start(
        { email: 'user@example.com', password: PASSWORD },
        '127.0.0.1',
      ),
    ).rejects.toBeInstanceOf(HttpException);
  });
});
