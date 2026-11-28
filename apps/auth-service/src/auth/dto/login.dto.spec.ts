import { loginSchema } from './login.dto.js';
import { registerSchema } from './register.dto.js';

describe('loginSchema', () => {
  it('normalizes the email exactly like registration', () => {
    const input = {
      email: '  User@Example.COM ',
      password: 'StrongPassword123!',
    };

    expect(loginSchema.parse(input).email).toBe('user@example.com');
    expect(loginSchema.parse(input).email).toBe(
      registerSchema.parse(input).email,
    );
  });

  it('keeps the password exactly as sent', () => {
    const password = '  spaces and CASE  ';

    expect(
      loginSchema.parse({ email: 'a@example.com', password }).password,
    ).toBe(password);
  });

  it('accepts passwords shorter than the registration minimum', () => {
    expect(
      loginSchema.safeParse({ email: 'a@example.com', password: 'short' })
        .success,
    ).toBe(true);
  });

  it.each([
    ['an invalid email', { email: 'nope', password: 'x' }],
    ['a missing email', { password: 'x' }],
    ['a missing password', { email: 'a@example.com' }],
    ['an empty password', { email: 'a@example.com', password: '' }],
    [
      'a too long password',
      { email: 'a@example.com', password: 'a'.repeat(129) },
    ],
    ['a non-string password', { email: 'a@example.com', password: 1234 }],
    [
      'an unknown property',
      { email: 'a@example.com', password: 'x', admin: true },
    ],
  ])('rejects %s', (_name, body) => {
    expect(loginSchema.safeParse(body).success).toBe(false);
  });
});
