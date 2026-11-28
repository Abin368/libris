import { envValidationSchema } from './env.validation.js';

const SECRET = 'a-valid-secret-with-more-than-thirty-two-characters';

const validate = (overrides: Record<string, unknown> = {}) =>
  envValidationSchema.validate(
    {
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: 5435,
      AUTH_DATABASE_URL: 'postgresql://user:pw@localhost:5435/auth_db',
      JWT_ACCESS_SECRET: SECRET,
      ...overrides,
    },
    { abortEarly: false },
  );

describe('envValidationSchema (JWT / refresh settings)', () => {
  it('applies secure defaults: 15 minute access tokens, 7 day sessions, /auth cookie path', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(value.REFRESH_TOKEN_TTL_SECONDS).toBe(604_800);
    expect(value.REFRESH_COOKIE_PATH).toBe('/auth');
  });

  it('requires JWT_ACCESS_SECRET', () => {
    const { error } = validate({ JWT_ACCESS_SECRET: undefined });

    expect(error?.message).toContain('"JWT_ACCESS_SECRET" is required');
  });

  it('rejects a short secret without echoing it', () => {
    const short = 'too-short-secret';

    const { error } = validate({ JWT_ACCESS_SECRET: short });

    expect(error?.message).toContain('at least 32 characters');
    expect(error?.message).not.toContain(short);
  });

  it('rejects the placeholder secret in production only, without echoing it', () => {
    const placeholder =
      'change-me-generate-a-random-secret-of-at-least-32-characters';

    expect(validate({ JWT_ACCESS_SECRET: placeholder }).error).toBeUndefined();

    const { error } = validate({
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: placeholder,
    });
    expect(error?.message).toContain('placeholder');
    expect(error?.message).not.toContain(placeholder);
  });

  it.each([
    ['JWT_ACCESS_TTL_SECONDS', 0],
    ['JWT_ACCESS_TTL_SECONDS', 3601],
    ['JWT_ACCESS_TTL_SECONDS', 1.5],
    ['REFRESH_TOKEN_TTL_SECONDS', 10],
    ['REFRESH_TOKEN_TTL_SECONDS', 91 * 24 * 60 * 60],
    ['REFRESH_COOKIE_PATH', 'auth'],
    ['REFRESH_COOKIE_PATH', '/a b'],
  ])('rejects %s=%s', (key, value) => {
    expect(validate({ [key]: value }).error).toBeDefined();
  });

  it('accepts configured values', () => {
    const { error, value } = validate({
      JWT_ACCESS_TTL_SECONDS: '600',
      REFRESH_TOKEN_TTL_SECONDS: '86400',
      REFRESH_COOKIE_PATH: '/api/auth',
    });

    expect(error).toBeUndefined();
    expect(value.JWT_ACCESS_TTL_SECONDS).toBe(600);
    expect(value.REFRESH_TOKEN_TTL_SECONDS).toBe(86_400);
    expect(value.REFRESH_COOKIE_PATH).toBe('/api/auth');
  });
});
