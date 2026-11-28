import type { AuthSettings } from './auth-settings.js';
import { RefreshCookieService } from './refresh-cookie.service.js';

const createSettings = (secure: boolean) =>
  ({
    refreshCookieName: 'refresh_token',
    refreshTokenTtlSeconds: 604_800,
    refreshCookieOptions: {
      httpOnly: true,
      secure,
      sameSite: 'strict',
      path: '/auth',
    },
  }) as AuthSettings;

describe('RefreshCookieService', () => {
  const expiresAt = new Date('2026-12-05T10:00:00.000Z');
  let reply: {
    setCookie: ReturnType<typeof vi.fn>;
    clearCookie: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    reply = { setCookie: vi.fn(), clearCookie: vi.fn() };
  });

  it('sets an HttpOnly, SameSite=Strict, path-restricted cookie with the session lifetime', () => {
    new RefreshCookieService(createSettings(false)).set(
      reply,
      'tok',
      expiresAt,
    );

    expect(reply.setCookie).toHaveBeenCalledWith('refresh_token', 'tok', {
      httpOnly: true,
      secure: false,
      sameSite: 'strict',
      path: '/auth',
      expires: expiresAt,
      maxAge: 604_800,
    });
  });

  it('marks the cookie Secure when configured for production', () => {
    new RefreshCookieService(createSettings(true)).set(reply, 'tok', expiresAt);

    expect(reply.setCookie.mock.calls[0][2]).toMatchObject({ secure: true });
  });

  it.each([false, true])(
    'clears the cookie with the same attributes it is set with (secure=%s)',
    (secure) => {
      const cookies = new RefreshCookieService(createSettings(secure));

      cookies.set(reply, 'tok', expiresAt);
      cookies.clear(reply);

      const {
        expires: _expires,
        maxAge: _maxAge,
        ...setAttributes
      } = reply.setCookie.mock.calls[0][2];
      expect(reply.clearCookie).toHaveBeenCalledWith(
        'refresh_token',
        setAttributes,
      );
    },
  );

  it('reads the token from the request cookies', () => {
    const cookies = new RefreshCookieService(createSettings(false));

    expect(cookies.read({ cookies: { refresh_token: 'abc' } })).toBe('abc');
    expect(cookies.read({ cookies: { other: 'abc' } })).toBeUndefined();
    expect(cookies.read({})).toBeUndefined();
  });
});
