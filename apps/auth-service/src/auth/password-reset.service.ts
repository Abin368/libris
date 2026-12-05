import { createHash, randomBytes } from 'node:crypto';

import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { EmailService } from '../email/email.service.js';
import { AuthSettings } from './auth-settings.js';
import { OtpService } from './otp.service.js';
import { PasswordService } from './password.service.js';

const REQUEST_SUCCESS_MESSAGE = 'A reset code has been sent.';
const UNKNOWN_EMAIL_MESSAGE = 'No account found with this email.';
const OAUTH_ONLY_MESSAGE =
  'This account uses Google sign-in. Sign in with Google instead.';
const EMAIL_DELIVERY_FAILED_MESSAGE =
  'Could not send reset email. Please try again.';
const INVALID_OTP_MESSAGE = 'Invalid or expired reset code';
const INVALID_RESET_TOKEN_MESSAGE = 'Invalid or expired reset token';
const PASSWORD_MISMATCH_MESSAGE = 'Passwords do not match';
const RESEND_COOLDOWN_MESSAGE =
  'Please wait before requesting another reset code';

export interface PasswordResetRequestResult {
  message: string;
  challengeId: string;
  expiresIn: number;
  resendAvailableIn: number;
}

export interface PasswordResetVerifyResult {
  resetToken: string;
  expiresIn: number;
}

export interface PasswordResetCompleteResult {
  message: string;
}

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OtpService) private readonly otps: OtpService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(EmailService) private readonly email: EmailService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}

  async requestReset(
    email: string,
    clientIp: string | undefined,
  ): Promise<PasswordResetRequestResult> {
    const ipHash = this.hashIp(clientIp);
    await this.assertRequestRateLimits(email, ipHash);

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true },
    });

    if (user === null) {
      throw new BadRequestException(UNKNOWN_EMAIL_MESSAGE);
    }

    // OAuth-only accounts cannot reset a password they do not have.
    if (user.passwordHash === null) {
      throw new BadRequestException(OAUTH_ONLY_MESSAGE);
    }

    const otp = this.otps.generate();
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.settings.passwordResetOtpTtlSeconds * 1000,
    );

    const challenge = await this.prisma.passwordResetChallenge.create({
      data: {
        email,
        userId: user.id,
        otpHash: this.otps.hash(otp),
        expiresAt,
        lastSentAt: now,
        maxAttempts: this.settings.passwordResetMaxAttempts,
        requestIpHash: ipHash,
      },
      select: { id: true },
    });

    try {
      await this.email.sendPasswordResetOtp(email, otp);
    } catch {
      this.logger.error('Password-reset OTP email delivery failed');
      throw new BadGatewayException(EMAIL_DELIVERY_FAILED_MESSAGE);
    }

    return {
      message: REQUEST_SUCCESS_MESSAGE,
      challengeId: challenge.id,
      expiresIn: this.settings.passwordResetOtpTtlSeconds,
      resendAvailableIn: this.settings.passwordResetResendCooldownSeconds,
    };
  }

  async resendOtp(
    challengeId: string,
    clientIp: string | undefined,
  ): Promise<PasswordResetRequestResult> {
    const challenge = await this.prisma.passwordResetChallenge.findUnique({
      where: { id: challengeId },
      select: {
        id: true,
        email: true,
        userId: true,
        consumedAt: true,
        lastSentAt: true,
        expiresAt: true,
      },
    });

    if (
      challenge === null ||
      challenge.consumedAt !== null ||
      challenge.expiresAt <= new Date()
    ) {
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    // Legacy rows created before explicit validation had no linked user.
    if (challenge.userId === null) {
      throw new BadRequestException(UNKNOWN_EMAIL_MESSAGE);
    }

    const elapsedMs = Date.now() - challenge.lastSentAt.getTime();
    const cooldownMs =
      this.settings.passwordResetResendCooldownSeconds * 1000;
    if (elapsedMs < cooldownMs) {
      throw new HttpException(
        {
          message: RESEND_COOLDOWN_MESSAGE,
          resendAvailableIn: Math.ceil((cooldownMs - elapsedMs) / 1000),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const ipHash = this.hashIp(clientIp);
    await this.assertRequestRateLimits(challenge.email, ipHash);

    const otp = this.otps.generate();
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.settings.passwordResetOtpTtlSeconds * 1000,
    );

    await this.prisma.passwordResetChallenge.update({
      where: { id: challenge.id },
      data: {
        otpHash: this.otps.hash(otp),
        expiresAt,
        lastSentAt: now,
        attemptCount: 0,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        requestIpHash: ipHash,
      },
      select: { id: true },
    });

    try {
      await this.email.sendPasswordResetOtp(challenge.email, otp);
    } catch {
      this.logger.error('Password-reset OTP resend email delivery failed');
      throw new BadGatewayException(EMAIL_DELIVERY_FAILED_MESSAGE);
    }

    return {
      message: REQUEST_SUCCESS_MESSAGE,
      challengeId: challenge.id,
      expiresIn: this.settings.passwordResetOtpTtlSeconds,
      resendAvailableIn: this.settings.passwordResetResendCooldownSeconds,
    };
  }

  async verifyOtp(
    challengeId: string,
    otp: string,
  ): Promise<PasswordResetVerifyResult> {
    const now = new Date();

    type VerifyOutcome =
      | { readonly kind: 'ok'; readonly resetToken: string }
      | { readonly kind: 'invalid' };

    const outcome = await this.prisma.$transaction(
      async (tx): Promise<VerifyOutcome> => {
        await tx.$queryRaw`
          SELECT 1 FROM "password_reset_challenges"
          WHERE "id" = ${challengeId}::uuid
          FOR UPDATE
        `;

        const challenge = await tx.passwordResetChallenge.findUnique({
          where: { id: challengeId },
          select: {
            id: true,
            userId: true,
            otpHash: true,
            expiresAt: true,
            consumedAt: true,
            attemptCount: true,
            maxAttempts: true,
            resetTokenHash: true,
          },
        });

        if (
          challenge === null ||
          challenge.userId === null ||
          challenge.consumedAt !== null ||
          challenge.expiresAt <= now ||
          challenge.resetTokenHash !== null
        ) {
          return { kind: 'invalid' };
        }

        if (challenge.attemptCount >= challenge.maxAttempts) {
          return { kind: 'invalid' };
        }

        const matches = this.otps.verify(otp, challenge.otpHash);
        if (!matches) {
          await tx.passwordResetChallenge.update({
            where: { id: challenge.id },
            data: { attemptCount: { increment: 1 } },
            select: { id: true },
          });
          return { kind: 'invalid' };
        }

        const resetToken = randomBytes(32).toString('base64url');
        const resetTokenHash = this.hashToken(resetToken);
        const resetTokenExpiresAt = new Date(
          now.getTime() + this.settings.passwordResetTokenTtlSeconds * 1000,
        );

        await tx.passwordResetChallenge.update({
          where: { id: challenge.id },
          data: {
            resetTokenHash,
            resetTokenExpiresAt,
            // Invalidate the OTP so it cannot be reused.
            otpHash: this.otps.hash(this.otps.generate()),
          },
          select: { id: true },
        });

        return { kind: 'ok', resetToken };
      },
    );

    if (outcome.kind !== 'ok') {
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    return {
      resetToken: outcome.resetToken,
      expiresIn: this.settings.passwordResetTokenTtlSeconds,
    };
  }

  async completeReset(
    resetToken: string,
    password: string,
    confirmPassword: string,
  ): Promise<PasswordResetCompleteResult> {
    if (password !== confirmPassword) {
      throw new BadRequestException(PASSWORD_MISMATCH_MESSAGE);
    }

    const resetTokenHash = this.hashToken(resetToken);
    const now = new Date();
    const passwordHash = await this.passwords.hash(password);

    type CompleteOutcome =
      | { readonly kind: 'ok' }
      | { readonly kind: 'invalid' };

    const outcome = await this.prisma.$transaction(
      async (tx): Promise<CompleteOutcome> => {
        const challenge = await tx.passwordResetChallenge.findUnique({
          where: { resetTokenHash },
          select: {
            id: true,
            userId: true,
            consumedAt: true,
            resetTokenExpiresAt: true,
          },
        });

        if (
          challenge === null ||
          challenge.userId === null ||
          challenge.consumedAt !== null ||
          challenge.resetTokenExpiresAt === null ||
          challenge.resetTokenExpiresAt <= now
        ) {
          return { kind: 'invalid' };
        }

        await tx.$queryRaw`
          SELECT 1 FROM "password_reset_challenges"
          WHERE "id" = ${challenge.id}::uuid
          FOR UPDATE
        `;

        const locked = await tx.passwordResetChallenge.findUniqueOrThrow({
          where: { id: challenge.id },
          select: {
            userId: true,
            consumedAt: true,
            resetTokenExpiresAt: true,
          },
        });

        if (
          locked.userId === null ||
          locked.consumedAt !== null ||
          locked.resetTokenExpiresAt === null ||
          locked.resetTokenExpiresAt <= now
        ) {
          return { kind: 'invalid' };
        }

        const consumed = await tx.passwordResetChallenge.updateMany({
          where: {
            id: challenge.id,
            consumedAt: null,
            resetTokenHash,
          },
          data: { consumedAt: now },
        });
        if (consumed.count !== 1) {
          return { kind: 'invalid' };
        }

        await tx.user.update({
          where: { id: locked.userId },
          data: { passwordHash },
          select: { id: true },
        });

        await tx.refreshSession.updateMany({
          where: { userId: locked.userId, revokedAt: null },
          data: { revokedAt: now },
        });

        // Invalidate any other open reset challenges for this user.
        await tx.passwordResetChallenge.updateMany({
          where: {
            userId: locked.userId,
            consumedAt: null,
            id: { not: challenge.id },
          },
          data: { consumedAt: now },
        });

        return { kind: 'ok' };
      },
    );

    if (outcome.kind !== 'ok') {
      throw new BadRequestException(INVALID_RESET_TOKEN_MESSAGE);
    }

    return {
      message: 'Password updated. Please sign in with your new password.',
    };
  }

  private async assertRequestRateLimits(
    email: string,
    ipHash: string | null,
  ): Promise<void> {
    const windowStart = new Date(
      Date.now() - this.settings.passwordResetRequestWindowSeconds * 1000,
    );

    const emailCount = await this.prisma.passwordResetChallenge.count({
      where: { email, createdAt: { gte: windowStart } },
    });
    if (emailCount >= this.settings.passwordResetMaxRequestsPerEmail) {
      throw new HttpException(
        'Too many password reset requests. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (ipHash !== null) {
      const ipCount = await this.prisma.passwordResetChallenge.count({
        where: { requestIpHash: ipHash, createdAt: { gte: windowStart } },
      });
      if (ipCount >= this.settings.passwordResetMaxRequestsPerIp) {
        throw new HttpException(
          'Too many password reset requests. Please try again later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private hashIp(ip: string | undefined): string | null {
    if (!ip || ip.length === 0) {
      return null;
    }
    return createHash('sha256')
      .update(`${this.settings.otpHashPepper}:ip:${ip}`)
      .digest('hex');
  }
}
