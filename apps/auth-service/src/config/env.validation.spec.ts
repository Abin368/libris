import { envValidationSchema } from './env.validation.js';

const SECRET = 'sup3r-s3cret-pa55word';

const validate = (overrides: Record<string, unknown>) =>
  envValidationSchema.validate(
    {
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: '5435',
      AUTH_DATABASE_URL: `postgresql://libris:${SECRET}@localhost:5435/auth_db?schema=public`,
      ...overrides,
    },
    { abortEarly: false },
  );

describe('envValidationSchema AUTH_DATABASE_URL', () => {
  it.each(['postgresql', 'postgres'])('accepts a %s:// URL', (scheme) => {
    const { error } = validate({
      AUTH_DATABASE_URL: `${scheme}://libris:${SECRET}@localhost:5435/auth_db`,
    });

    expect(error).toBeUndefined();
  });

  it('is required', () => {
    const { error } = validate({ AUTH_DATABASE_URL: undefined });

    expect(error?.message).toContain('"AUTH_DATABASE_URL" is required');
  });

  it.each([
    ['not a URL', `not-a-url-${SECRET}`],
    [
      'a non-postgres scheme',
      `mysql://libris:${SECRET}@localhost:3306/auth_db`,
    ],
    [
      'a missing database name',
      `postgresql://libris:${SECRET}@localhost:5435/`,
    ],
    ['a missing host', `postgresql://libris:${SECRET}@/auth_db`],
  ])('rejects %s without leaking the value', (_label, value) => {
    const { error } = validate({ AUTH_DATABASE_URL: value });

    expect(error).toBeDefined();
    expect(error?.message).toContain('AUTH_DATABASE_URL');
    expect(JSON.stringify(error?.message)).not.toContain(SECRET);
  });
});
