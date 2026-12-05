import { createAdminSchema } from './admin.dto.js';

const VALID_PASSWORD = 'TemporaryPass1!';

describe('createAdminSchema', () => {
  it('accepts a valid email and temporary password', () => {
    const result = createAdminSchema.safeParse({
      email: '  Admin@Example.COM ',
      temporaryPassword: VALID_PASSWORD,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('admin@example.com');
      expect(result.data.temporaryPassword).toBe(VALID_PASSWORD);
    }
  });

  it('rejects an unexpected role property', () => {
    const result = createAdminSchema.safeParse({
      email: 'admin@example.com',
      temporaryPassword: VALID_PASSWORD,
      role: 'ADMIN',
    });

    expect(result.success).toBe(false);
  });

  it('rejects a weak temporary password', () => {
    expect(
      createAdminSchema.safeParse({
        email: 'admin@example.com',
        temporaryPassword: 'short',
      }).success,
    ).toBe(false);
  });

  it('rejects an invalid email', () => {
    expect(
      createAdminSchema.safeParse({
        email: 'not-an-email',
        temporaryPassword: VALID_PASSWORD,
      }).success,
    ).toBe(false);
  });

  it('does not echo the temporary password in validation errors', () => {
    const temporaryPassword = 'short-pw';
    const result = createAdminSchema.safeParse({
      email: 'admin@example.com',
      temporaryPassword,
    });

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).not.toContain(
      temporaryPassword,
    );
  });
});
