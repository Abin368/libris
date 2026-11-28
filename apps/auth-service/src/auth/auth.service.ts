import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthSettings } from './auth-settings.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';

/** Public representation of a newly registered user (never contains secrets). */
export interface RegisteredUser {
  id: string;
  email: string;
  createdAt: Date;
}

/**
 * Credentials produced by login and refresh. `refreshToken` is the raw opaque
 * value and must only ever be delivered through the HttpOnly cookie.
 */
export interface AuthSession {
  accessToken: string;
  /** Access token lifetime in seconds. */
  expiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

const EMAIL_TAKEN_MESSAGE = 'An account with this email already exists';
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';
const INVALID_REFRESH_MESSAGE = 'Invalid or expired refresh token';

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(AccessTokenService)
    private readonly accessTokens: AccessTokenService,
    @Inject(RefreshTokenService)
    private readonly refreshTokens: RefreshTokenService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}

  /**
   * Registers a user. `email` is expected to be already normalized by the
   * request validation (trimmed + lower-cased).
   */
  async register({ email, password }: RegisterDto): Promise<RegisteredUser> {
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(EMAIL_TAKEN_MESSAGE);
    }

    const passwordHash = await this.passwords.hash(password);

    try {
      // `select` keeps passwordHash from ever leaving the persistence layer;
      // the explicit mapping below guarantees the response shape regardless.
      const user = await this.prisma.user.create({
        data: { email, passwordHash },
        select: { id: true, email: true, createdAt: true },
      });
      return { id: user.id, email: user.email, createdAt: user.createdAt };
    } catch (error) {
      // A concurrent request may have registered the same email between the
      // lookup above and this insert; the unique index is the source of truth.
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException(EMAIL_TAKEN_MESSAGE);
      }

      // Log only the error type: persistence errors may embed query details.
      this.logger.error(
        `User creation failed (${error instanceof Error ? error.name : 'unknown error'})`,
      );
      throw new InternalServerErrorException('Registration failed');
    }
  }

  /**
   * Authenticates by email + password. `email` is expected to be already
   * normalized by the request validation. An unknown email and a wrong
   * password are indistinguishable to the caller (same error, same work).
   */
  async login({ email, password }: LoginDto): Promise<AuthSession> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true },
    });

    const valid = await this.passwords.verify(
      user?.passwordHash ?? null,
      password,
    );
    if (!user || !valid) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const refresh = this.refreshTokens.generate();
    const expiresAt = this.newRefreshExpiry();
    await this.prisma.refreshSession.create({
      data: { userId: user.id, tokenHash: refresh.tokenHash, expiresAt },
      select: { id: true },
    });

    return this.buildSession(user.id, refresh.token, expiresAt);
  }

  /**
   * Rotates a refresh token: the presented session is revoked and a new one
   * is created in a single transaction. The conditional `updateMany` is the
   * atomic gate: of any number of concurrent requests with the same token,
   * exactly one matches `revokedAt IS NULL` and the rest are rejected, so a
   * used token can never be redeemed twice.
   */
  async refresh(presentedToken: string): Promise<AuthSession> {
    if (!this.refreshTokens.isWellFormed(presentedToken)) {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }

    const presentedHash = this.refreshTokens.hash(presentedToken);
    const next = this.refreshTokens.generate();
    const expiresAt = this.newRefreshExpiry();
    const now = new Date();

    const userId = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.refreshSession.updateMany({
        where: {
          tokenHash: presentedHash,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now },
      });
      if (revoked.count !== 1) {
        return null;
      }

      const previous = await tx.refreshSession.findUniqueOrThrow({
        where: { tokenHash: presentedHash },
        select: { userId: true },
      });
      await tx.refreshSession.create({
        data: {
          userId: previous.userId,
          tokenHash: next.tokenHash,
          expiresAt,
        },
        select: { id: true },
      });
      return previous.userId;
    });

    if (userId === null) {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }
    return this.buildSession(userId, next.token, expiresAt);
  }

  /**
   * Revokes the session behind a refresh token. Idempotent and silent: a
   * missing, malformed, unknown, expired or already revoked token is a no-op.
   */
  async logout(presentedToken: string | undefined): Promise<void> {
    if (!this.refreshTokens.isWellFormed(presentedToken)) {
      return;
    }

    await this.prisma.refreshSession.updateMany({
      where: {
        tokenHash: this.refreshTokens.hash(presentedToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  private newRefreshExpiry(): Date {
    return new Date(Date.now() + this.settings.refreshTokenTtlSeconds * 1000);
  }

  private async buildSession(
    userId: string,
    refreshToken: string,
    refreshTokenExpiresAt: Date,
  ): Promise<AuthSession> {
    const { token, expiresIn } = await this.accessTokens.issue(userId);
    return {
      accessToken: token,
      expiresIn,
      refreshToken,
      refreshTokenExpiresAt,
    };
  }
}
