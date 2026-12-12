import { createHash } from 'node:crypto';

import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmailService } from '../email/email.service.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthSettings } from './auth-settings.js';
import type { AuthSession } from './auth.service.js';
import type { RegisterDto } from './dto/register.dto.js';
import { OtpService } from './otp.service.js';
import { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import type { UserRole as AccessUserRole } from './user-role.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { toUserRegisteredOutboxEvent } from './events/user-registered.event.js';

const EMAIL_TAKEN_MESSAGE = 'An account with this email already exists';
const REQUEST_SUCCESS_MESSAGE = 'A verification code has been sent.';
const EMAIL_DELIVERY_FAILED_MESSAGE =
  'Could not send verification email. Please try again.';
const INVALID_OTP_MESSAGE = 'Invalid or expired verification code';
const RESEND_COOLDOWN_MESSAGE =
  'Please wait before requesting another verification code';
const REGISTRATION_FAILED_MESSAGE = 'Registration failed';

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

export interface RegistrationStartResult {
  message: string;
  challengeId: string;
  expiresIn: number;
  resendAvailableIn: number;
}

@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OtpService) private readonly otps: OtpService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(EmailService) private readonly email: EmailService,
    @Inject(AccessTokenService)
    private readonly accessTokens: AccessTokenService,
    @Inject(RefreshTokenService)
    private readonly refreshTokens: RefreshTokenService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
    @Inject(OutboxWriterService)
    private readonly outboxWriter: OutboxWriterService,
  ) {}

  /**
   * Starts email+password registration: stores a pending challenge with the
   * hashed password and emails a six-digit OTP. The user row is created only
   * after a successful OTP verification (same OTP machinery as password reset).
   */
  async start(
    { email, password }: RegisterDto,
    clientIp: string | undefined,
  ): Promise<RegistrationStartResult> {
    const ipHash = this.hashIp(clientIp);
    await this.assertRequestRateLimits(email, ipHash);

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(EMAIL_TAKEN_MESSAGE);
    }

    const passwordHash = await this.passwords.hash(password);
    const otp = this.otps.generate();
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.settings.passwordResetOtpTtlSeconds * 1000,
    );

    const challenge = await this.prisma.registrationChallenge.create({
      data: {
        email,
        passwordHash,
        otpHash: this.otps.hash(otp),
        expiresAt,
        lastSentAt: now,
        maxAttempts: this.settings.passwordResetMaxAttempts,
        requestIpHash: ipHash,
      },
      select: { id: true },
    });

    try {
      await this.email.sendRegistrationOtp(email, otp);
    } catch {
      this.logger.error('Registration OTP email delivery failed');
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
  ): Promise<RegistrationStartResult> {
    const challenge = await this.prisma.registrationChallenge.findUnique({
      where: { id: challengeId },
      select: {
        id: true,
        email: true,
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

    const existing = await this.prisma.user.findUnique({
      where: { email: challenge.email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(EMAIL_TAKEN_MESSAGE);
    }

    const otp = this.otps.generate();
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.settings.passwordResetOtpTtlSeconds * 1000,
    );

    await this.prisma.registrationChallenge.update({
      where: { id: challenge.id },
      data: {
        otpHash: this.otps.hash(otp),
        expiresAt,
        lastSentAt: now,
        attemptCount: 0,
        requestIpHash: ipHash,
      },
      select: { id: true },
    });

    try {
      await this.email.sendRegistrationOtp(challenge.email, otp);
    } catch {
      this.logger.error('Registration OTP resend email delivery failed');
      throw new BadGatewayException(EMAIL_DELIVERY_FAILED_MESSAGE);
    }

    return {
      message: REQUEST_SUCCESS_MESSAGE,
      challengeId: challenge.id,
      expiresIn: this.settings.passwordResetOtpTtlSeconds,
      resendAvailableIn: this.settings.passwordResetResendCooldownSeconds,
    };
  }

  /**
   * Verifies the OTP, creates the user with `emailVerifiedAt`, and issues a
   * session (access token + refresh cookie credentials).
   */
  async verifyOtp(
    challengeId: string,
    otp: string,
  ): Promise<AuthSession> {
    const now = new Date();

    type VerifyOutcome =
      | {
          readonly kind: 'ok';
          readonly userId: string;
          readonly role: AccessUserRole;
        }
      | { readonly kind: 'invalid' }
      | { readonly kind: 'conflict' };

    const outcome = await this.prisma.$transaction(
      async (tx): Promise<VerifyOutcome> => {
        await tx.$queryRaw`
          SELECT 1 FROM "registration_challenges"
          WHERE "id" = ${challengeId}::uuid
          FOR UPDATE
        `;

        const challenge = await tx.registrationChallenge.findUnique({
          where: { id: challengeId },
          select: {
            id: true,
            email: true,
            passwordHash: true,
            otpHash: true,
            expiresAt: true,
            consumedAt: true,
            attemptCount: true,
            maxAttempts: true,
          },
        });

        if (
          challenge === null ||
          challenge.consumedAt !== null ||
          challenge.expiresAt <= now
        ) {
          return { kind: 'invalid' };
        }

        if (challenge.attemptCount >= challenge.maxAttempts) {
          return { kind: 'invalid' };
        }

        const matches = this.otps.verify(otp, challenge.otpHash);
        if (!matches) {
          await tx.registrationChallenge.update({
            where: { id: challenge.id },
            data: { attemptCount: { increment: 1 } },
            select: { id: true },
          });
          return { kind: 'invalid' };
        }

        const consumed = await tx.registrationChallenge.updateMany({
          where: {
            id: challenge.id,
            consumedAt: null,
          },
          data: {
            consumedAt: now,
            // Invalidate the OTP so it cannot be reused.
            otpHash: this.otps.hash(this.otps.generate()),
          },
        });
        if (consumed.count !== 1) {
          return { kind: 'invalid' };
        }

        let user: { id: string; role: AccessUserRole };
        try {
          user = await tx.user.create({
            data: {
              email: challenge.email,
              passwordHash: challenge.passwordHash,
              emailVerifiedAt: now,
              role: UserRole.USER,
            },
            select: { id: true, role: true },
          });
        } catch (error) {
          if (isUniqueConstraintViolation(error)) {
            return { kind: 'conflict' };
          }
          throw error;
        }

        await this.outboxWriter.enqueue(
          tx,
          toUserRegisteredOutboxEvent({ userId: user.id }),
        );

        // Invalidate any other open registration challenges for this email.
        await tx.registrationChallenge.updateMany({
          where: {
            email: challenge.email,
            consumedAt: null,
            id: { not: challenge.id },
          },
          data: { consumedAt: now },
        });

        return { kind: 'ok', userId: user.id, role: user.role };
      },
    );

    if (outcome.kind === 'conflict') {
      throw new ConflictException(EMAIL_TAKEN_MESSAGE);
    }
    if (outcome.kind !== 'ok') {
      throw new BadRequestException(INVALID_OTP_MESSAGE);
    }

    try {
      const refresh = this.refreshTokens.generate();
      const familyId = this.refreshTokens.generateFamilyId();
      const expiresAt = new Date(
        Date.now() + this.settings.refreshTokenTtlSeconds * 1000,
      );
      await this.prisma.refreshSession.create({
        data: {
          userId: outcome.userId,
          familyId,
          tokenHash: refresh.tokenHash,
          expiresAt,
        },
        select: { id: true },
      });

      const { token, expiresIn } = await this.accessTokens.issue(
        outcome.userId,
        outcome.role,
      );
      return {
        accessToken: token,
        expiresIn,
        refreshToken: refresh.token,
        refreshTokenExpiresAt: expiresAt,
        user: { id: outcome.userId, role: outcome.role },
      };
    } catch (error) {
      this.logger.error(
        `Registration session issuance failed (${error instanceof Error ? error.name : 'unknown error'})`,
      );
      throw new InternalServerErrorException(REGISTRATION_FAILED_MESSAGE);
    }
  }

  private async assertRequestRateLimits(
    email: string,
    ipHash: string | null,
  ): Promise<void> {
    const windowStart = new Date(
      Date.now() - this.settings.passwordResetRequestWindowSeconds * 1000,
    );

    const emailCount = await this.prisma.registrationChallenge.count({
      where: { email, createdAt: { gte: windowStart } },
    });
    if (emailCount >= this.settings.passwordResetMaxRequestsPerEmail) {
      throw new HttpException(
        'Too many registration attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (ipHash !== null) {
      const ipCount = await this.prisma.registrationChallenge.count({
        where: { requestIpHash: ipHash, createdAt: { gte: windowStart } },
      });
      if (ipCount >= this.settings.passwordResetMaxRequestsPerIp) {
        throw new HttpException(
          'Too many registration attempts. Please try again later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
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
