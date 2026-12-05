import {
  BadGatewayException,
  BadRequestException,
  HttpException,
} from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service.js';
import type { EmailService } from '../email/email.service.js';
import type { AuthSettings } from './auth-settings.js';
import { OtpService } from './otp.service.js';
import type { PasswordService } from './password.service.js';
import { PasswordResetService } from './password-reset.service.js';

describe('PasswordResetService', () => {
  const settings = {
    otpHashPepper: 'unit-test-otp-pepper-32chars-min!!',
    passwordResetOtpTtlSeconds: 300,
    passwordResetResendCooldownSeconds: 60,
    passwordResetMaxAttempts: 5,
    passwordResetTokenTtlSeconds: 600,
    passwordResetMaxRequestsPerEmail: 5,
    passwordResetMaxRequestsPerIp: 20,
    passwordResetRequestWindowSeconds: 3600,
  } as AuthSettings;

  const otpService = new OtpService(settings);
  const fixedOtp = '123456';

  let prisma: {
    user: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    passwordResetChallenge: {
      create: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      findUniqueOrThrow: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
    };
    refreshSession: { updateMany: ReturnType<typeof vi.fn> };
    $queryRaw: ReturnType<typeof vi.fn>;
    $transaction: ReturnType<typeof vi.fn>;
  };
  let email: { sendPasswordResetOtp: ReturnType<typeof vi.fn> };
  let passwords: { hash: ReturnType<typeof vi.fn> };
  let service: PasswordResetService;

  beforeEach(() => {
    vi.spyOn(otpService, 'generate').mockReturnValue(fixedOtp);
    prisma = {
      user: {
        findUnique: vi.fn(),
        update: vi.fn().mockResolvedValue({ id: 'user-1' }),
      },
      passwordResetChallenge: {
        create: vi.fn().mockResolvedValue({ id: 'challenge-1' }),
        findUnique: vi.fn(),
        findUniqueOrThrow: vi.fn(),
        update: vi.fn().mockResolvedValue({ id: 'challenge-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        count: vi.fn().mockResolvedValue(0),
      },
      refreshSession: {
        updateMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
      $transaction: vi.fn(),
    };
    prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
    email = {
      sendPasswordResetOtp: vi.fn().mockResolvedValue(undefined),
    };
    passwords = {
      hash: vi.fn().mockResolvedValue('argon-hash'),
    };
    service = new PasswordResetService(
      prisma as unknown as PrismaService,
      otpService,
      passwords as unknown as PasswordService,
      email as unknown as EmailService,
      settings,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends email and returns an explicit success for known password accounts', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: 'hash',
    });

    const result = await service.requestReset('user@example.com', '127.0.0.1');

    expect(result.message).toBe('A reset code has been sent.');
    expect(result.challengeId).toBe('challenge-1');
    expect(email.sendPasswordResetOtp).toHaveBeenCalledWith(
      'user@example.com',
      fixedOtp,
    );
    const createData = prisma.passwordResetChallenge.create.mock.calls[0][0]
      .data as { otpHash: string; userId: string };
    expect(createData.userId).toBe('user-1');
    expect(createData.otpHash).toBe(otpService.hash(fixedOtp));
    expect(createData.otpHash).not.toBe(fixedOtp);
  });

  it('rejects unknown emails without creating a challenge or sending mail', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.requestReset('missing@example.com', '127.0.0.1'),
    ).rejects.toMatchObject({
      response: { message: 'No account found with this email.' },
    });
    expect(prisma.passwordResetChallenge.create).not.toHaveBeenCalled();
    expect(email.sendPasswordResetOtp).not.toHaveBeenCalled();
  });

  it('rejects OAuth-only accounts without sending mail', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: null,
    });

    await expect(
      service.requestReset('oauth@example.com', '127.0.0.1'),
    ).rejects.toMatchObject({
      response: {
        message:
          'This account uses Google sign-in. Sign in with Google instead.',
      },
    });
    expect(prisma.passwordResetChallenge.create).not.toHaveBeenCalled();
    expect(email.sendPasswordResetOtp).not.toHaveBeenCalled();
  });

  it('fails the request when email delivery fails', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: 'hash',
    });
    email.sendPasswordResetOtp.mockRejectedValue(new Error('smtp down'));

    await expect(
      service.requestReset('user@example.com', '127.0.0.1'),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('rejects resend for legacy challenges without a linked user', async () => {
    prisma.passwordResetChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      email: 'missing@example.com',
      userId: null,
      consumedAt: null,
      lastSentAt: new Date(Date.now() - 120_000),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      service.resendOtp('challenge-1', '127.0.0.1'),
    ).rejects.toMatchObject({
      response: { message: 'No account found with this email.' },
    });
    expect(email.sendPasswordResetOtp).not.toHaveBeenCalled();
  });

  it('enforces resend cooldown', async () => {
    prisma.passwordResetChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      email: 'user@example.com',
      userId: 'user-1',
      consumedAt: null,
      lastSentAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      service.resendOtp('challenge-1', '127.0.0.1'),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('rejects invalid OTP and increments attempts', async () => {
    prisma.passwordResetChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      userId: 'user-1',
      otpHash: otpService.hash(fixedOtp),
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      attemptCount: 0,
      maxAttempts: 5,
      resetTokenHash: null,
    });

    await expect(
      service.verifyOtp('challenge-1', '000000'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.passwordResetChallenge.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { attemptCount: { increment: 1 } },
      }),
    );
  });

  it('rejects expired OTP challenges', async () => {
    prisma.passwordResetChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      userId: 'user-1',
      otpHash: otpService.hash(fixedOtp),
      expiresAt: new Date(Date.now() - 1000),
      consumedAt: null,
      attemptCount: 0,
      maxAttempts: 5,
      resetTokenHash: null,
    });

    await expect(
      service.verifyOtp('challenge-1', fixedOtp),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects OTP after max attempts', async () => {
    prisma.passwordResetChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      userId: 'user-1',
      otpHash: otpService.hash(fixedOtp),
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      attemptCount: 5,
      maxAttempts: 5,
      resetTokenHash: null,
    });

    await expect(
      service.verifyOtp('challenge-1', fixedOtp),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('issues a one-time reset token after a valid OTP', async () => {
    prisma.passwordResetChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      userId: 'user-1',
      otpHash: otpService.hash(fixedOtp),
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      attemptCount: 0,
      maxAttempts: 5,
      resetTokenHash: null,
    });

    const result = await service.verifyOtp('challenge-1', fixedOtp);
    expect(result.resetToken).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(result.expiresIn).toBe(600);
    expect(prisma.passwordResetChallenge.update).toHaveBeenCalled();
  });

  it('completes reset, updates password, and revokes refresh sessions', async () => {
    prisma.passwordResetChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      userId: 'user-1',
      consumedAt: null,
      resetTokenExpiresAt: new Date(Date.now() + 60_000),
    });
    prisma.passwordResetChallenge.findUniqueOrThrow.mockResolvedValue({
      userId: 'user-1',
      consumedAt: null,
      resetTokenExpiresAt: new Date(Date.now() + 60_000),
    });

    const result = await service.completeReset(
      'a'.repeat(43),
      'NewPassword123!',
      'NewPassword123!',
    );

    expect(result.message).toContain('Password updated');
    expect(passwords.hash).toHaveBeenCalledWith('NewPassword123!');
    expect(prisma.user.update).toHaveBeenCalled();
    expect(prisma.refreshSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', revokedAt: null },
      }),
    );
  });

  it('rejects mismatched passwords', async () => {
    await expect(
      service.completeReset('token', 'NewPassword123!', 'OtherPassword123!'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects concurrent reuse of a consumed reset token', async () => {
    prisma.passwordResetChallenge.findUnique.mockResolvedValue({
      id: 'challenge-1',
      userId: 'user-1',
      consumedAt: null,
      resetTokenExpiresAt: new Date(Date.now() + 60_000),
    });
    prisma.passwordResetChallenge.findUniqueOrThrow.mockResolvedValue({
      userId: 'user-1',
      consumedAt: null,
      resetTokenExpiresAt: new Date(Date.now() + 60_000),
    });
    prisma.passwordResetChallenge.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.completeReset('a'.repeat(43), 'NewPassword123!', 'NewPassword123!'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rate-limits repeated requests by email', async () => {
    prisma.passwordResetChallenge.count.mockResolvedValue(5);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: 'hash',
    });

    await expect(
      service.requestReset('user@example.com', '127.0.0.1'),
    ).rejects.toBeInstanceOf(HttpException);
  });
});
