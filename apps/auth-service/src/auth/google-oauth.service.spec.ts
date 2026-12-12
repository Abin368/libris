import {
  BadRequestException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service.js';
import type { AccessTokenService } from './access-token.service.js';
import type { AuthSettings } from './auth-settings.js';
import { GoogleOAuthService } from './google-oauth.service.js';
import { OAuthStartRateLimiter } from './oauth-start-rate-limiter.js';
import type { PasswordService } from './password.service.js';
import { RefreshTokenService } from './refresh-token.service.js';

describe('GoogleOAuthService', () => {
  const settings = {
    googleOAuthEnabled: true,
    googleOAuthClientId: 'client-id',
    googleOAuthClientSecret: 'client-secret',
    googleOAuthCallbackUrl:
      'http://localhost:3004/api/auth/oauth/google/callback',
    oauthFrontendBaseUrl: 'http://localhost:3004',
    oauthAllowedReturnOrigins: ['http://localhost:3004'],
    oauthStateTtlSeconds: 600,
    oauthLinkChallengeTtlSeconds: 600,
    oauthStartMaxRequestsPerIp: 100,
    oauthStartRequestWindowSeconds: 900,
    otpHashPepper: 'unit-test-otp-pepper-32chars-min!!',
    refreshTokenTtlSeconds: 604_800,
  } as AuthSettings;

  let prisma: {
    oAuthState: {
      create: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
    oAuthAccount: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    oAuthLinkChallenge: {
      create: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
    };
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    refreshSession: { create: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let accessTokens: { issue: ReturnType<typeof vi.fn> };
  let passwords: { verify: ReturnType<typeof vi.fn> };
  let oauthStartRateLimiter: OAuthStartRateLimiter;
  let outboxWriter: { enqueue: ReturnType<typeof vi.fn> };
  let service: GoogleOAuthService;

  beforeEach(() => {
    prisma = {
      oAuthState: {
        create: vi.fn().mockResolvedValue({ id: 'state-row' }),
        findUnique: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      oAuthAccount: {
        findUnique: vi.fn(),
        create: vi.fn().mockResolvedValue({ id: 'oauth-1' }),
      },
      oAuthLinkChallenge: {
        create: vi.fn().mockResolvedValue({ id: 'link-1' }),
        findUnique: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn().mockResolvedValue({ id: 'user-1' }),
      },
      refreshSession: {
        create: vi.fn().mockResolvedValue({ id: 'session-1' }),
      },
      $transaction: vi.fn(),
    };
    prisma.$transaction.mockImplementation(async (callback) =>
      callback(prisma),
    );
    accessTokens = {
      issue: vi
        .fn()
        .mockResolvedValue({ token: 'access.jwt', expiresIn: 900 }),
    };
    passwords = { verify: vi.fn().mockResolvedValue(true) };
    oauthStartRateLimiter = new OAuthStartRateLimiter(settings);
    outboxWriter = {
      enqueue: vi.fn().mockResolvedValue({ id: 'outbox-1' }),
    };
    service = new GoogleOAuthService(
      prisma as unknown as PrismaService,
      settings,
      accessTokens as unknown as AccessTokenService,
      new RefreshTokenService(),
      passwords as unknown as PasswordService,
      oauthStartRateLimiter,
      outboxWriter as never,
    );
  });

  it('rejects start when Google OAuth is disabled', async () => {
    const disabledSettings = Object.assign(
      Object.create(Object.getPrototypeOf(settings)),
      settings,
      { googleOAuthEnabled: false },
    ) as AuthSettings;
    const disabled = new GoogleOAuthService(
      prisma as unknown as PrismaService,
      disabledSettings,
      accessTokens as unknown as AccessTokenService,
      new RefreshTokenService(),
      passwords as unknown as PasswordService,
      new OAuthStartRateLimiter(disabledSettings),
      outboxWriter as never,
    );

    await expect(disabled.start(undefined)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('creates PKCE state and returns a Google authorization URL', async () => {
    const result = await service.start(
      'http://localhost:3004/oauth/callback',
      '127.0.0.1',
    );
    expect(result.authorizationUrl).toContain('accounts.google.com');
    expect(result.authorizationUrl).toContain('code_challenge_method=S256');
    expect(result.authorizationUrl).toContain('state=');
    expect(prisma.oAuthState.create).toHaveBeenCalled();
  });

  it('rate-limits OAuth start per IP without blocking other IPs', async () => {
    const tight = Object.assign(
      Object.create(Object.getPrototypeOf(settings)),
      settings,
      { oauthStartMaxRequestsPerIp: 1 },
    ) as AuthSettings;
    const limited = new GoogleOAuthService(
      prisma as unknown as PrismaService,
      tight,
      accessTokens as unknown as AccessTokenService,
      new RefreshTokenService(),
      passwords as unknown as PasswordService,
      new OAuthStartRateLimiter(tight),
      outboxWriter as never,
    );

    await limited.start(undefined, '10.0.0.8');
    await expect(limited.start(undefined, '10.0.0.8')).rejects.toBeInstanceOf(
      HttpException,
    );
    await expect(limited.start(undefined, '10.0.0.9')).resolves.toBeDefined();
  });

  it('rejects disallowed returnTo origins', async () => {
    await expect(
      service.start('https://evil.example/steal'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('redirects cancelled OAuth to /oauth/callback without secrets', async () => {
    const result = await service.handleCallback({ error: 'access_denied' });
    expect(result).toEqual({
      kind: 'error',
      code: 'cancelled',
      returnTo: 'http://localhost:3004/oauth/callback',
    });
    expect(JSON.stringify(result)).not.toMatch(/client-secret|id_token|code=/i);
  });

  it('redirects invalid_callback to /oauth/callback', async () => {
    const result = await service.handleCallback({});
    expect(result).toEqual({
      kind: 'error',
      code: 'invalid_callback',
      returnTo: 'http://localhost:3004/oauth/callback',
    });
  });

  it('redirects invalid_state to /oauth/callback', async () => {
    prisma.$transaction.mockResolvedValue(null);
    const result = await service.handleCallback({
      code: 'abc',
      state: 'missing',
    });
    expect(result).toEqual({
      kind: 'error',
      code: 'invalid_state',
      returnTo: 'http://localhost:3004/oauth/callback',
    });
  });

  it('creates new Google users as USER and never as ADMIN', async () => {
    prisma.user.create.mockResolvedValue({
      id: 'user-new',
      role: 'USER',
    });

    // Exercise the private create path through the transaction helper used by
    // first-time Google sign-in.
    const created = await (
      service as unknown as {
        createGoogleUser: (
          email: string,
          providerSubject: string,
        ) => Promise<{ id: string; role: string }>;
      }
    ).createGoogleUser('fresh@example.com', 'google-sub-new');

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'fresh@example.com',
          role: 'USER',
        }),
      }),
    );
    expect(created.role).toBe('USER');
    expect(created.role).not.toBe('ADMIN');
    expect(outboxWriter.enqueue).toHaveBeenCalled();
  });

  it('requires password proof before linking an existing password account', async () => {
    prisma.oAuthLinkChallenge.findUnique.mockResolvedValue({
      id: 'link-1',
      userId: 'user-1',
      provider: 'google',
      providerSubject: 'google-sub',
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
    });
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: 'USER',
      passwordHash: 'hash',
    });

    const session = await service.completeLink('link-1', 'Password123456');
    expect(session.accessToken).toBe('access.jwt');
    expect(prisma.oAuthAccount.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          provider: 'google',
          providerSubject: 'google-sub',
          userId: 'user-1',
        }),
      }),
    );
  });

  it('rejects link completion with a wrong password', async () => {
    prisma.oAuthLinkChallenge.findUnique.mockResolvedValue({
      id: 'link-1',
      userId: 'user-1',
      provider: 'google',
      providerSubject: 'google-sub',
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
    });
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: 'USER',
      passwordHash: 'hash',
    });
    passwords.verify.mockResolvedValue(false);

    await expect(
      service.completeLink('link-1', 'wrong'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.oAuthAccount.create).not.toHaveBeenCalled();
  });

  it('rejects expired link challenges', async () => {
    prisma.oAuthLinkChallenge.findUnique.mockResolvedValue({
      id: 'link-1',
      userId: 'user-1',
      provider: 'google',
      providerSubject: 'google-sub',
      expiresAt: new Date(Date.now() - 1000),
      consumedAt: null,
    });

    await expect(
      service.completeLink('link-1', 'Password123456'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
