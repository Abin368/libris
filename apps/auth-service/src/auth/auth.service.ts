import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthSettings } from './auth-settings.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import type { UserRole as AccessUserRole } from './user-role.js';

/**
 * Credentials produced by register, login and refresh. `refreshToken` is the
 * raw opaque value and must only ever be delivered through the HttpOnly cookie.
 */
export interface AuthSession {
  accessToken: string;
  /** Access token lifetime in seconds. */
  expiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  /** Caller identity already proven by this session (avoids a follow-up /me). */
  user: {
    id: string;
    role: AccessUserRole;
  };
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
   * Registers a user and immediately issues a session so the client does not
   * need a second Argon2 verify via login. `email` is expected to be already
   * normalized by the request validation (trimmed + lower-cased).
   */
  async register({ email, password }: RegisterDto): Promise<AuthSession> {
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(EMAIL_TAKEN_MESSAGE);
    }

    const passwordHash = await this.passwords.hash(password);

    let user: { id: string; role: AccessUserRole };
    try {
      // `select` keeps passwordHash from ever leaving the persistence layer.
      // Role is never taken from the request; new accounts are always USER.
      user = await this.prisma.user.create({
        data: { email, passwordHash, role: UserRole.USER },
        select: { id: true, role: true },
      });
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

    const refresh = this.refreshTokens.generate();
    const familyId = this.refreshTokens.generateFamilyId();
    const expiresAt = this.newRefreshExpiry();
    await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: refresh.tokenHash,
        expiresAt,
      },
      select: { id: true },
    });

    return this.buildSession(user.id, user.role, refresh.token, expiresAt);
  }

  /**
   * Authenticates by email + password. `email` is expected to be already
   * normalized by the request validation. An unknown email and a wrong
   * password are indistinguishable to the caller (same error, same work).
   */
  async login({ email, password }: LoginDto): Promise<AuthSession> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, role: true },
    });

    const valid = await this.passwords.verify(
      user?.passwordHash ?? null,
      password,
    );
    if (!user || !valid) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const refresh = this.refreshTokens.generate();
    const familyId = this.refreshTokens.generateFamilyId();
    const expiresAt = this.newRefreshExpiry();
    await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: refresh.tokenHash,
        expiresAt,
      },
      select: { id: true },
    });

    return this.buildSession(user.id, user.role, refresh.token, expiresAt);
  }

  /**
   * Rotates a refresh token within its login family, or revokes the entire
   * family if a previously revoked token is presented again (reuse detection).
   *
   * Locking all rows of `familyId` in deterministic primary-key order
   * serializes concurrent rotations and reuse checks on the same family
   * without blocking other devices/sessions or risking deadlocks.
   */
  async refresh(presentedToken: string): Promise<AuthSession> {
    if (!this.refreshTokens.isWellFormed(presentedToken)) {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }

    const presentedHash = this.refreshTokens.hash(presentedToken);
    const next = this.refreshTokens.generate();
    const expiresAt = this.newRefreshExpiry();
    const now = new Date();

    type RefreshOutcome =
      | { readonly kind: 'rotated'; readonly userId: string }
      | { readonly kind: 'reused'; readonly familyId: string }
      | { readonly kind: 'invalid' };

    const outcome = await this.prisma.$transaction(
      async (tx): Promise<RefreshOutcome> => {
        const target = await tx.refreshSession.findUnique({
          where: { tokenHash: presentedHash },
          select: { id: true, userId: true, familyId: true },
        });
        if (target === null) {
          return { kind: 'invalid' };
        }

        await tx.$queryRaw`
          SELECT 1 FROM "refresh_sessions"
          WHERE "family_id" = ${target.familyId}::uuid
          ORDER BY "id" ASC
          FOR UPDATE
        `;

        const current = await tx.refreshSession.findUniqueOrThrow({
          where: { id: target.id },
          select: { revokedAt: true, expiresAt: true },
        });

        if (current.revokedAt !== null) {
          // Reuse of a revoked token: revoke every active session in this family.
          // Return normally (do not throw inside `$transaction`) so Prisma
          // commits the revocation before the 401 is raised to the caller.
          await tx.refreshSession.updateMany({
            where: { familyId: target.familyId, revokedAt: null },
            data: { revokedAt: now },
          });
          return { kind: 'reused', familyId: target.familyId };
        }

        if (current.expiresAt <= now) {
          return { kind: 'invalid' };
        }

        await tx.refreshSession.update({
          where: { id: target.id },
          data: { revokedAt: now },
          select: { id: true },
        });
        await tx.refreshSession.create({
          data: {
            userId: target.userId,
            familyId: target.familyId,
            tokenHash: next.tokenHash,
            expiresAt,
          },
          select: { id: true },
        });
        return { kind: 'rotated', userId: target.userId };
      },
    );

    if (outcome.kind === 'reused') {
      this.logger.warn(
        `Refresh token reuse detected; revoked session family ${outcome.familyId}`,
      );
    }
    if (outcome.kind !== 'rotated') {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: outcome.userId },
      select: { role: true },
    });
    return this.buildSession(outcome.userId, user.role, next.token, expiresAt);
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
    role: AccessUserRole,
    refreshToken: string,
    refreshTokenExpiresAt: Date,
  ): Promise<AuthSession> {
    const { token, expiresIn } = await this.accessTokens.issue(userId, role);
    return {
      accessToken: token,
      expiresIn,
      refreshToken,
      refreshTokenExpiresAt,
      user: { id: userId, role },
    };
  }
}
