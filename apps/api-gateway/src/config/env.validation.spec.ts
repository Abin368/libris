import { envValidationSchema } from './env.validation.js';

describe('envValidationSchema', () => {
  const valid = {
    POSTGRES_HOST: 'localhost',
    POSTGRES_PORT: '5435',
    AUTH_SERVICE_URL: 'http://localhost:3001',
  };

  const validate = (overrides: Record<string, string | undefined> = {}) =>
    envValidationSchema.validate({ ...valid, ...overrides });

  it('applies defaults for PORT and AUTH_SERVICE_TIMEOUT_MS', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.PORT).toBe(3000);
    expect(value.AUTH_SERVICE_TIMEOUT_MS).toBe(5000);
  });

  it('requires AUTH_SERVICE_URL', () => {
    expect(validate({ AUTH_SERVICE_URL: undefined }).error).toBeDefined();
  });

  it.each(['localhost:3001', 'ftp://localhost:3001', 'not a url'])(
    'rejects AUTH_SERVICE_URL=%s',
    (url) => {
      expect(validate({ AUTH_SERVICE_URL: url }).error).toBeDefined();
    },
  );

  it('coerces a numeric AUTH_SERVICE_TIMEOUT_MS string', () => {
    expect(
      validate({ AUTH_SERVICE_TIMEOUT_MS: '2500' }).value
        .AUTH_SERVICE_TIMEOUT_MS,
    ).toBe(2500);
  });

  it.each(['0', '50', '60001', 'abc', '1.5'])(
    'rejects AUTH_SERVICE_TIMEOUT_MS=%s',
    (timeout) => {
      expect(
        validate({ AUTH_SERVICE_TIMEOUT_MS: timeout }).error,
      ).toBeDefined();
    },
  );
});
