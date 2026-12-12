import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessTokenService } from './access-token.service.js';
import { AdminCreateRateLimiter } from './admin-create-rate-limiter.js';
import { AuthSettings } from './auth-settings.js';
import type { CreateAdminDto } from './dto/admin.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import type { UserRole as AccessUserRole } from './user-role.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { toUserRegisteredOutboxEvent } from './events/user-registered.event.js';

const EMAIL_TAKEN_MESSAGE = 'An account with this email already exists';

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

/** Safe administrator record returned by admin management APIs. */
export interface AdminAccount {
  id: string;
  email: string;
  role: 'ADMIN';
}

/** Minimal administrator record for the internal S2S directory. */
export interface AdminDirectoryEntry {
  id: string;
  email: string;
}

/**
 * Credentials produced by register-verify, login and refresh. `refreshToken`
 * is the raw opaque value and must only ever be delivered through the HttpOnly
 * cookie.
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

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';
const INVALID_REFRESH_MESSAGE = 'Invalid or expired refresh token';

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
    @Inject(AdminCreateRateLimiter)
    private readonly adminCreateRateLimiter: AdminCreateRateLimiter,
    @Inject(OutboxWriterService)
    private readonly outboxWriter: OutboxWriterService,
  ) {}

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

  /**
   * Creates another administrator account. Role is always ADMIN — never taken
   * from the request. Does not issue a session for the new account.
   */
  async createAdmin(
    createdByUserId: string,
    { email, temporaryPassword }: CreateAdminDto,
  ): Promise<AdminAccount> {
    this.adminCreateRateLimiter.assertAllowed(createdByUserId);

    const passwordHash = await this.passwords.hash(temporaryPassword);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email,
            passwordHash,
            emailVerifiedAt: new Date(),
            role: UserRole.ADMIN,
          },
          select: { id: true, email: true, role: true },
        });
        await this.outboxWriter.enqueue(
          tx,
          toUserRegisteredOutboxEvent({ userId: created.id }),
        );
        return created;
      });

      this.logger.log(
        `Admin created by=${createdByUserId} admin=${user.id}`,
      );

      return { id: user.id, email: user.email, role: 'ADMIN' };
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException(EMAIL_TAKEN_MESSAGE);
      }
      throw error;
    }
  }

  /** Lists administrator accounts only. Never returns password hashes. */
  async listAdmins(): Promise<AdminAccount[]> {
    const admins = await this.prisma.user.findMany({
      where: { role: UserRole.ADMIN },
      select: { id: true, email: true, role: true },
      orderBy: { createdAt: 'asc' },
    });
    return admins.map((admin) => ({
      id: admin.id,
      email: admin.email,
      role: 'ADMIN' as const,
    }));
  }

  /**
   * Internal S2S admin directory: only `id` and `email` for `role=ADMIN`.
   * Never returns passwords, OAuth records, refresh sessions or roles.
   */
  async listAdminDirectory(): Promise<AdminDirectoryEntry[]> {
    return this.prisma.user.findMany({
      where: { role: UserRole.ADMIN },
      select: { id: true, email: true },
      orderBy: { createdAt: 'asc' },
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
