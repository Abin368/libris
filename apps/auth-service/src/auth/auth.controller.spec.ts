import { UnauthorizedException } from '@nestjs/common';

import { AuthController } from './auth.controller.js';
import type { AuthService, AuthSession } from './auth.service.js';
import type { GoogleOAuthService } from './google-oauth.service.js';
import type { PasswordResetService } from './password-reset.service.js';
import type { RegistrationService } from './registration.service.js';
import type { RefreshCookieService } from './refresh-cookie.service.js';

describe('AuthController', () => {
  const session: AuthSession = {
    accessToken: 'access.jwt.token',
    expiresIn: 900,
    refreshToken: 'raw-refresh-token',
    refreshTokenExpiresAt: new Date('2026-12-05T10:00:00.000Z'),
    user: { id: 'user-1', role: 'USER' },
  };
  const reply = {
    setCookie: vi.fn(),
    clearCookie: vi.fn(),
    status: vi.fn(),
    header: vi.fn(),
    send: vi.fn(),
  };
  const request = { ip: '127.0.0.1', headers: {} };

  let authService: {
    login: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
    createAdmin: ReturnType<typeof vi.fn>;
    listAdmins: ReturnType<typeof vi.fn>;
  };
  let passwordReset: {
    requestReset: ReturnType<typeof vi.fn>;
    resendOtp: ReturnType<typeof vi.fn>;
    verifyOtp: ReturnType<typeof vi.fn>;
    completeReset: ReturnType<typeof vi.fn>;
  };
  let registration: {
    start: ReturnType<typeof vi.fn>;
    resendOtp: ReturnType<typeof vi.fn>;
    verifyOtp: ReturnType<typeof vi.fn>;
  };
  let googleOAuth: {
    start: ReturnType<typeof vi.fn>;
    handleCallback: ReturnType<typeof vi.fn>;
    completeLink: ReturnType<typeof vi.fn>;
  };
  let cookies: {
    read: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
  let controller: AuthController;

  beforeEach(() => {
    reply.setCookie.mockClear();
    reply.clearCookie.mockClear();
    reply.status.mockReset();
    reply.header.mockReset();
    reply.send.mockReset();
    reply.status.mockReturnValue(reply);
    reply.header.mockReturnValue(reply);
    authService = {
      login: vi.fn().mockResolvedValue(session),
      refresh: vi.fn().mockResolvedValue(session),
      logout: vi.fn().mockResolvedValue(undefined),
      createAdmin: vi.fn().mockResolvedValue({
        id: 'admin-2',
        email: 'new-admin@example.com',
        role: 'ADMIN',
      }),
      listAdmins: vi.fn().mockResolvedValue([
        { id: 'admin-1', email: 'admin@example.com', role: 'ADMIN' },
      ]),
    };
    passwordReset = {
      requestReset: vi.fn(),
      resendOtp: vi.fn(),
      verifyOtp: vi.fn(),
      completeReset: vi.fn(),
    };
    registration = {
      start: vi.fn().mockResolvedValue({
        message: 'A verification code has been sent.',
        challengeId: 'challenge-1',
        expiresIn: 300,
        resendAvailableIn: 60,
      }),
      resendOtp: vi.fn(),
      verifyOtp: vi.fn().mockResolvedValue(session),
    };
    googleOAuth = {
      start: vi.fn(),
      handleCallback: vi.fn(),
      completeLink: vi.fn().mockResolvedValue(session),
    };
    cookies = { read: vi.fn(), set: vi.fn(), clear: vi.fn() };
    controller = new AuthController(
      authService as unknown as AuthService,
      passwordReset as unknown as PasswordResetService,
      registration as unknown as RegistrationService,
      googleOAuth as unknown as GoogleOAuthService,
      cookies as unknown as RefreshCookieService,
    );
  });

  it('register starts an OTP challenge without setting a session cookie', async () => {
    const body = await controller.register(
      { email: 'user@example.com', password: 'pw' },
      request,
    );

    expect(registration.start).toHaveBeenCalledWith(
      { email: 'user@example.com', password: 'pw' },
      '127.0.0.1',
    );
    expect(cookies.set).not.toHaveBeenCalled();
    expect(body).toEqual({
      message: 'A verification code has been sent.',
      challengeId: 'challenge-1',
      expiresIn: 300,
      resendAvailableIn: 60,
    });
  });

  it('register verify puts the refresh token in the cookie and returns user claims', async () => {
    const body = await controller.verifyRegistration(
      { challengeId: 'challenge-1', otp: '123456' },
      reply,
    );

    expect(registration.verifyOtp).toHaveBeenCalledWith(
      'challenge-1',
      '123456',
    );
    expect(cookies.set).toHaveBeenCalledWith(
      reply,
      'raw-refresh-token',
      session.refreshTokenExpiresAt,
    );
    expect(body).toEqual({
      accessToken: 'access.jwt.token',
      tokenType: 'Bearer',
      expiresIn: 900,
      user: { id: 'user-1', role: 'USER' },
    });
    expect(JSON.stringify(body)).not.toContain('raw-refresh-token');
  });

  it('login puts the refresh token in the cookie and never in the body', async () => {
    const body = await controller.login(
      { email: 'user@example.com', password: 'pw' },
      reply,
    );

    expect(cookies.set).toHaveBeenCalledWith(
      reply,
      'raw-refresh-token',
      session.refreshTokenExpiresAt,
    );
    expect(body).toEqual({
      accessToken: 'access.jwt.token',
      tokenType: 'Bearer',
      expiresIn: 900,
      user: { id: 'user-1', role: 'USER' },
    });
    expect(JSON.stringify(body)).not.toContain('raw-refresh-token');
  });

  it('login propagates authentication failures and sets no cookie', async () => {
    authService.login.mockRejectedValue(new UnauthorizedException());

    await expect(
      controller.login({ email: 'user@example.com', password: 'pw' }, reply),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(cookies.set).not.toHaveBeenCalled();
  });

  it('refresh rotates the cookie when the presented token is valid', async () => {
    cookies.read.mockReturnValue('presented-refresh');
    const body = await controller.refresh(request as never, reply);

    expect(authService.refresh).toHaveBeenCalledWith('presented-refresh');
    expect(cookies.set).toHaveBeenCalled();
    expect(body.accessToken).toBe('access.jwt.token');
  });

  it('refresh clears the cookie when the presented token is rejected', async () => {
    cookies.read.mockReturnValue('bad-token');
    authService.refresh.mockRejectedValue(new UnauthorizedException());

    await expect(
      controller.refresh(request as never, reply),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(cookies.clear).toHaveBeenCalledWith(reply);
  });

  it('logout always clears the cookie', async () => {
    cookies.read.mockReturnValue('presented-refresh');
    await controller.logout(request as never, reply);
    expect(authService.logout).toHaveBeenCalledWith('presented-refresh');
    expect(cookies.clear).toHaveBeenCalledWith(reply);
  });

  it('me returns the authenticated user claims', () => {
    expect(controller.me({ id: 'user-1', role: 'USER' })).toEqual({
      id: 'user-1',
      role: 'USER',
    });
  });

  it('createAdmin delegates to the service without returning secrets', async () => {
    const body = await controller.createAdmin(
      { id: 'admin-1', role: 'ADMIN' },
      {
        email: 'new-admin@example.com',
        temporaryPassword: 'TemporaryPass12',
      },
    );

    expect(authService.createAdmin).toHaveBeenCalledWith('admin-1', {
      email: 'new-admin@example.com',
      temporaryPassword: 'TemporaryPass12',
    });
    expect(body).toEqual({
      id: 'admin-2',
      email: 'new-admin@example.com',
      role: 'ADMIN',
    });
    expect(JSON.stringify(body)).not.toContain('TemporaryPass12');
    expect(cookies.set).not.toHaveBeenCalled();
  });

  it('listAdmins returns administrator accounts', async () => {
    await expect(controller.listAdmins()).resolves.toEqual([
      { id: 'admin-1', email: 'admin@example.com', role: 'ADMIN' },
    ]);
    expect(authService.listAdmins).toHaveBeenCalled();
  });
});
