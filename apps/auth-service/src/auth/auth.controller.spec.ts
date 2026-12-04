import { UnauthorizedException } from '@nestjs/common';

import { AuthController } from './auth.controller.js';
import type { AuthService, AuthSession } from './auth.service.js';
import type { RefreshCookieService } from './refresh-cookie.service.js';

describe('AuthController', () => {
  const session: AuthSession = {
    accessToken: 'access.jwt.token',
    expiresIn: 900,
    refreshToken: 'raw-refresh-token',
    refreshTokenExpiresAt: new Date('2026-12-05T10:00:00.000Z'),
    user: { id: 'user-1', role: 'USER' },
  };
  const reply = { setCookie: vi.fn(), clearCookie: vi.fn() };

  let authService: {
    register: ReturnType<typeof vi.fn>;
    login: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };
  let cookies: {
    read: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
  let controller: AuthController;

  beforeEach(() => {
    authService = {
      register: vi.fn().mockResolvedValue(session),
      login: vi.fn().mockResolvedValue(session),
      refresh: vi.fn().mockResolvedValue(session),
      logout: vi.fn().mockResolvedValue(undefined),
    };
    cookies = { read: vi.fn(), set: vi.fn(), clear: vi.fn() };
    controller = new AuthController(
      authService as unknown as AuthService,
      cookies as unknown as RefreshCookieService,
    );
  });

  it('register puts the refresh token in the cookie and returns user claims', async () => {
    const body = await controller.register(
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

  it('refresh rotates the cookie and returns a new access token', async () => {
    cookies.read.mockReturnValue('old-token');

    const body = await controller.refresh({}, reply);

    expect(authService.refresh).toHaveBeenCalledWith('old-token');
    expect(cookies.set).toHaveBeenCalledWith(
      reply,
      'raw-refresh-token',
      session.refreshTokenExpiresAt,
    );
    expect(JSON.stringify(body)).not.toContain('raw-refresh-token');
  });

  it('refresh without a cookie is 401 and does not hit the service', async () => {
    cookies.read.mockReturnValue(undefined);

    await expect(controller.refresh({}, reply)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(authService.refresh).not.toHaveBeenCalled();
  });

  it('refresh clears the cookie when the token is rejected', async () => {
    cookies.read.mockReturnValue('bad-token');
    authService.refresh.mockRejectedValue(new UnauthorizedException());

    await expect(controller.refresh({}, reply)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(cookies.clear).toHaveBeenCalledWith(reply);
    expect(cookies.set).not.toHaveBeenCalled();
  });

  it('refresh keeps the cookie on unexpected (non-401) failures', async () => {
    cookies.read.mockReturnValue('good-token');
    authService.refresh.mockRejectedValue(new Error('db down'));

    await expect(controller.refresh({}, reply)).rejects.toThrow('db down');
    expect(cookies.clear).not.toHaveBeenCalled();
  });

  it('me returns the authenticated user id and role', () => {
    expect(controller.me({ id: 'user-1', role: 'USER' })).toEqual({
      id: 'user-1',
      role: 'USER',
    });
    expect(authService.login).not.toHaveBeenCalled();
  });

  it('logout revokes the session and always clears the cookie', async () => {
    cookies.read.mockReturnValue('tok');
    await controller.logout({}, reply);
    expect(authService.logout).toHaveBeenCalledWith('tok');
    expect(cookies.clear).toHaveBeenCalledWith(reply);

    cookies.clear.mockClear();
    cookies.read.mockReturnValue(undefined);
    await controller.logout({}, reply);
    expect(authService.logout).toHaveBeenLastCalledWith(undefined);
    expect(cookies.clear).toHaveBeenCalledWith(reply);
  });
});
