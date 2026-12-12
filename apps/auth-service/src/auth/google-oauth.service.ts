import { createHash, randomBytes } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';

import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthSettings } from './auth-settings.js';
import type { AuthSession } from './auth.service.js';
import { OAuthStartRateLimiter } from './oauth-start-rate-limiter.js';
import { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import type { UserRole as AccessUserRole } from './user-role.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { toUserRegisteredOutboxEvent } from './events/user-registered.event.js';

const GOOGLE_PROVIDER = 'google';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_ISSUERS = new Set([
  'https://accounts.google.com',
  'accounts.google.com',
]);

const googleJwks = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);

export interface GoogleStartResult {
  authorizationUrl: string;
}

export interface GoogleCallbackSuccess {
  readonly kind: 'session';
  readonly session: AuthSession;
  readonly returnTo: string;
}

export interface GoogleCallbackLinkRequired {
  readonly kind: 'link_required';
  readonly linkChallengeId: string;
  readonly returnTo: string;
}

export interface GoogleCallbackFailure {
  readonly kind: 'error';
  readonly code: string;
  readonly returnTo: string;
}

export type GoogleCallbackResult =
  | GoogleCallbackSuccess
  | GoogleCallbackLinkRequired
  | GoogleCallbackFailure;

interface GoogleIdClaims {
  readonly sub: string;
  readonly email?: string;
  readonly email_verified?: boolean | string;
}

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

@Injectable()
export class GoogleOAuthService {
  private readonly logger = new Logger(GoogleOAuthService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
    @Inject(AccessTokenService)
    private readonly accessTokens: AccessTokenService,
    @Inject(RefreshTokenService)
    private readonly refreshTokens: RefreshTokenService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(OAuthStartRateLimiter)
    private readonly oauthStartRateLimiter: OAuthStartRateLimiter,
    @Inject(OutboxWriterService)
    private readonly outboxWriter: OutboxWriterService,
  ) {}

  assertEnabled(): void {
    if (!this.settings.googleOAuthEnabled) {
      throw new ServiceUnavailableException(
        'Google sign-in is not configured',
      );
    }
  }

  async start(
    returnToRaw: string | undefined,
    clientIp?: string,
  ): Promise<GoogleStartResult> {
    this.assertEnabled();
    this.oauthStartRateLimiter.assertAllowed(clientIp);
    const returnTo = this.resolveReturnTo(returnToRaw);
    const state = randomBytes(32).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');
    const expiresAt = new Date(
      Date.now() + this.settings.oauthStateTtlSeconds * 1000,
    );

    await this.prisma.oAuthState.create({
      data: {
        state,
        codeVerifier,
        returnTo,
        expiresAt,
      },
      select: { id: true },
    });

    const params = new URLSearchParams({
      client_id: this.settings.googleOAuthClientId,
      redirect_uri: this.settings.googleOAuthCallbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });

    return {
      authorizationUrl: `${GOOGLE_AUTH_URL}?${params.toString()}`,
    };
  }

  async handleCallback(input: {
    code?: string;
    state?: string;
    error?: string;
  }): Promise<GoogleCallbackResult> {
    this.assertEnabled();

    const returnToFallback = this.defaultOAuthCallbackReturnTo();

    if (input.error) {
      return {
        kind: 'error',
        code: input.error === 'access_denied' ? 'cancelled' : 'provider_error',
        returnTo: returnToFallback,
      };
    }

    if (!input.code || !input.state) {
      return {
        kind: 'error',
        code: 'invalid_callback',
        returnTo: returnToFallback,
      };
    }

    const now = new Date();
    const oauthState = await this.prisma.$transaction(async (tx) => {
      const row = await tx.oAuthState.findUnique({
        where: { state: input.state },
        select: {
          id: true,
          codeVerifier: true,
          returnTo: true,
          expiresAt: true,
          consumedAt: true,
        },
      });
      if (
        row === null ||
        row.consumedAt !== null ||
        row.expiresAt <= now
      ) {
        return null;
      }
      const consumed = await tx.oAuthState.updateMany({
        where: { id: row.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        return null;
      }
      return row;
    });

    if (oauthState === null) {
      return {
        kind: 'error',
        code: 'invalid_state',
        returnTo: returnToFallback,
      };
    }

    try {
      const tokenResponse = await this.exchangeCode(
        input.code,
        oauthState.codeVerifier,
      );
      const claims = await this.verifyIdToken(tokenResponse.id_token);
      const email = claims.email?.trim().toLowerCase();
      const emailVerified =
        claims.email_verified === true || claims.email_verified === 'true';

      if (!email || !emailVerified) {
        return {
          kind: 'error',
          code: 'unverified_email',
          returnTo: oauthState.returnTo,
        };
      }

      const linked = await this.prisma.oAuthAccount.findUnique({
        where: {
          provider_providerSubject: {
            provider: GOOGLE_PROVIDER,
            providerSubject: claims.sub,
          },
        },
        select: { userId: true, user: { select: { id: true, role: true } } },
      });

      if (linked) {
        const session = await this.issueSession(
          linked.user.id,
          linked.user.role,
        );
        return {
          kind: 'session',
          session,
          returnTo: oauthState.returnTo,
        };
      }

      const existingByEmail = await this.prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          role: true,
          passwordHash: true,
          oauthAccounts: {
            where: { provider: GOOGLE_PROVIDER },
            select: { id: true },
            take: 1,
          },
        },
      });

      if (existingByEmail === null) {
        const user = await this.createGoogleUser(email, claims.sub);
        const session = await this.issueSession(user.id, user.role);
        return {
          kind: 'session',
          session,
          returnTo: oauthState.returnTo,
        };
      }

      if (existingByEmail.oauthAccounts.length > 0) {
        // Email belongs to another Google-linked account — never merge.
        return {
          kind: 'error',
          code: 'account_conflict',
          returnTo: oauthState.returnTo,
        };
      }

      // Password (or passwordless) account exists without Google link.
      // Require password proof before attaching the Google identity.
      const linkChallenge = await this.prisma.oAuthLinkChallenge.create({
        data: {
          userId: existingByEmail.id,
          email,
          provider: GOOGLE_PROVIDER,
          providerSubject: claims.sub,
          expiresAt: new Date(
            Date.now() + this.settings.oauthLinkChallengeTtlSeconds * 1000,
          ),
        },
        select: { id: true },
      });

      return {
        kind: 'link_required',
        linkChallengeId: linkChallenge.id,
        returnTo: oauthState.returnTo,
      };
    } catch (error) {
      this.logger.warn(
        `Google OAuth callback failed (${error instanceof Error ? error.name : 'unknown'})`,
      );
      return {
        kind: 'error',
        code: 'provider_error',
        returnTo: oauthState.returnTo,
      };
    }
  }

  /**
   * Completes a deferred Google link after the user proves password ownership.
   */
  async completeLink(
    linkChallengeId: string,
    password: string,
  ): Promise<AuthSession> {
    this.assertEnabled();
    const now = new Date();

    const challenge = await this.prisma.oAuthLinkChallenge.findUnique({
      where: { id: linkChallengeId },
      select: {
        id: true,
        userId: true,
        provider: true,
        providerSubject: true,
        expiresAt: true,
        consumedAt: true,
      },
    });

    if (
      challenge === null ||
      challenge.consumedAt !== null ||
      challenge.expiresAt <= now
    ) {
      throw new BadRequestException('Invalid or expired link challenge');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: challenge.userId },
      select: { id: true, role: true, passwordHash: true },
    });
    if (user === null || user.passwordHash === null) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await this.passwords.verify(user.passwordHash, password);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const consumed = await tx.oAuthLinkChallenge.updateMany({
          where: { id: challenge.id, consumedAt: null },
          data: { consumedAt: now },
        });
        if (consumed.count !== 1) {
          throw new BadRequestException('Invalid or expired link challenge');
        }

        await tx.oAuthAccount.create({
          data: {
            userId: user.id,
            provider: challenge.provider,
            providerSubject: challenge.providerSubject,
          },
          select: { id: true },
        });

        await tx.user.update({
          where: { id: user.id },
          data: { emailVerifiedAt: now },
          select: { id: true },
        });
      });
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException(
          'This Google account is already linked to another Libris user',
        );
      }
      throw error;
    }

    return this.issueSession(user.id, user.role);
  }

  private async createGoogleUser(
    email: string,
    providerSubject: string,
  ): Promise<{ id: string; role: AccessUserRole }> {
    const now = new Date();
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            passwordHash: null,
            emailVerifiedAt: now,
            role: UserRole.USER,
          },
          select: { id: true, role: true },
        });
        await tx.oAuthAccount.create({
          data: {
            userId: user.id,
            provider: GOOGLE_PROVIDER,
            providerSubject,
          },
          select: { id: true },
        });
        await this.outboxWriter.enqueue(
          tx,
          toUserRegisteredOutboxEvent({ userId: user.id }),
        );
        return user;
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }

  private async issueSession(
    userId: string,
    role: AccessUserRole,
  ): Promise<AuthSession> {
    const refresh = this.refreshTokens.generate();
    const familyId = this.refreshTokens.generateFamilyId();
    const expiresAt = new Date(
      Date.now() + this.settings.refreshTokenTtlSeconds * 1000,
    );
    await this.prisma.refreshSession.create({
      data: {
        userId,
        familyId,
        tokenHash: refresh.tokenHash,
        expiresAt,
      },
      select: { id: true },
    });

    const { token, expiresIn } = await this.accessTokens.issue(userId, role);
    return {
      accessToken: token,
      expiresIn,
      refreshToken: refresh.token,
      refreshTokenExpiresAt: expiresAt,
      user: { id: userId, role },
    };
  }

  private async exchangeCode(
    code: string,
    codeVerifier: string,
  ): Promise<{ id_token: string }> {
    const body = new URLSearchParams({
      code,
      client_id: this.settings.googleOAuthClientId,
      client_secret: this.settings.googleOAuthClientSecret,
      redirect_uri: this.settings.googleOAuthCallbackUrl,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    });

    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    if (!response.ok) {
      throw new Error(`token_exchange_failed_${response.status}`);
    }

    const json = (await response.json()) as { id_token?: string };
    if (!json.id_token) {
      throw new Error('missing_id_token');
    }
    return { id_token: json.id_token };
  }

  private async verifyIdToken(idToken: string): Promise<GoogleIdClaims> {
    const { payload } = await jwtVerify(idToken, googleJwks, {
      audience: this.settings.googleOAuthClientId,
      clockTolerance: 5,
    });

    const iss = typeof payload.iss === 'string' ? payload.iss : '';
    if (!GOOGLE_ISSUERS.has(iss)) {
      throw new Error('invalid_issuer');
    }

    const sub = typeof payload.sub === 'string' ? payload.sub : '';
    if (!sub) {
      throw new Error('missing_sub');
    }

    return {
      sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      email_verified: payload.email_verified as boolean | string | undefined,
    };
  }

  /** Safe frontend landing page for OAuth outcomes (never includes secrets). */
  private defaultOAuthCallbackReturnTo(): string {
    return `${this.settings.oauthFrontendBaseUrl.replace(/\/$/, '')}/oauth/callback`;
  }

  private resolveReturnTo(returnToRaw: string | undefined): string {
    const fallback = this.defaultOAuthCallbackReturnTo();
    if (!returnToRaw || returnToRaw.trim() === '') {
      return fallback;
    }

    let url: URL;
    try {
      url = new URL(returnToRaw, this.settings.oauthFrontendBaseUrl);
    } catch {
      throw new BadRequestException('Invalid returnTo URL');
    }

    const allowed = new Set([
      this.settings.oauthFrontendBaseUrl.replace(/\/$/, ''),
      ...this.settings.oauthAllowedReturnOrigins.map((o) =>
        o.replace(/\/$/, ''),
      ),
    ]);

    const origin = url.origin;
    if (!allowed.has(origin)) {
      throw new BadRequestException('returnTo origin is not allowed');
    }

    // Only allow path redirects on allowlisted origins (no open redirects).
    return `${origin}${url.pathname}${url.search}`;
  }
}
