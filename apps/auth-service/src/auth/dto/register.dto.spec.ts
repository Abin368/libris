import {
  EMAIL_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  registerSchema,
} from './register.dto.js';

const VALID_PASSWORD = 'StrongPassword123!';

describe('registerSchema', () => {
  it('accepts a valid body', () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: VALID_PASSWORD,
    });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      email: 'user@example.com',
      password: VALID_PASSWORD,
    });
  });

  it('normalizes the email by trimming whitespace and lower-casing', () => {
    const result = registerSchema.safeParse({
      email: '  User.Name@Example.COM \t',
      password: VALID_PASSWORD,
    });

    expect(result.data?.email).toBe('user.name@example.com');
  });

  it('never trims or modifies the password', () => {
    const password = `  ${VALID_PASSWORD}  `;
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password,
    });

    expect(result.data?.password).toBe(password);
  });

  it.each(['', 'not-an-email', 'user@', '@example.com', 'a b@example.com'])(
    'rejects the invalid email %j',
    (email) => {
      const result = registerSchema.safeParse({
        email,
        password: VALID_PASSWORD,
      });

      expect(result.success).toBe(false);
    },
  );

  it('rejects an email longer than the maximum length', () => {
    const email = `${'a'.repeat(EMAIL_MAX_LENGTH)}@example.com`;

    expect(
      registerSchema.safeParse({ email, password: VALID_PASSWORD }).success,
    ).toBe(false);
  });

  it(`rejects passwords shorter than ${PASSWORD_MIN_LENGTH} characters`, () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'a'.repeat(PASSWORD_MIN_LENGTH - 1),
    });

    expect(result.success).toBe(false);
  });

  it(`accepts passwords of exactly ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters`, () => {
    for (const length of [PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH]) {
      expect(
        registerSchema.safeParse({
          email: 'user@example.com',
          password: 'a'.repeat(length),
        }).success,
      ).toBe(true);
    }
  });

  it(`rejects passwords longer than ${PASSWORD_MAX_LENGTH} characters`, () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'a'.repeat(PASSWORD_MAX_LENGTH + 1),
    });

    expect(result.success).toBe(false);
  });

  it('counts whitespace toward the password length', () => {
    // 11 visible characters + 1 space: 12 characters, so it is valid.
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: `${'a'.repeat(11)} `,
    });

    expect(result.success).toBe(true);
  });

  it('rejects missing properties', () => {
    expect(
      registerSchema.safeParse({ email: 'user@example.com' }).success,
    ).toBe(false);
    expect(registerSchema.safeParse({ password: VALID_PASSWORD }).success).toBe(
      false,
    );
    expect(registerSchema.safeParse({}).success).toBe(false);
  });

  it('rejects non-string values', () => {
    expect(
      registerSchema.safeParse({ email: 123, password: VALID_PASSWORD })
        .success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({
        email: 'user@example.com',
        password: { $ne: null },
      }).success,
    ).toBe(false);
  });

  it('rejects unexpected properties instead of stripping them', () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: VALID_PASSWORD,
      role: 'admin',
    });

    expect(result.success).toBe(false);
  });

  it('does not echo the submitted password in validation errors', () => {
    const password = 'short-pw';
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password,
    });

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).not.toContain(password);
  });
});
