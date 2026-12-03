import { generateKeyPairSync } from 'node:crypto';

import {
  DEFAULT_BOOK_CATALOG_TIMEOUT_MS,
  DEFAULT_JWT_AUDIENCE,
  DEFAULT_JWT_ISSUER,
  DEFAULT_USER_SERVICE_TIMEOUT_MS,
  envValidationSchema,
  normalizePemKey,
} from './env.validation.js';

function generateP256PublicKeyPem(): string {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return publicKey.export({ type: 'spki', format: 'pem' }).toString();
}

function validEnv(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    SOCIAL_DATABASE_URL:
      'postgresql://social:unused@127.0.0.1:5435/social_db?schema=public',
    JWT_ACCESS_PUBLIC_KEY: generateP256PublicKeyPem(),
    USER_SERVICE_URL: 'http://localhost:3002',
    BOOK_CATALOG_SERVICE_URL: 'http://localhost:3003',
    ...overrides,
  };
}

describe('envValidationSchema', () => {
  it('applies defaults for optional settings', () => {
    const { error, value } = envValidationSchema.validate(validEnv());
    expect(error).toBeUndefined();
    expect(value.PORT).toBe(3007);
    expect(value.JWT_ISSUER).toBe(DEFAULT_JWT_ISSUER);
    expect(value.JWT_AUDIENCE).toBe(DEFAULT_JWT_AUDIENCE);
    expect(value.USER_SERVICE_TIMEOUT_MS).toBe(DEFAULT_USER_SERVICE_TIMEOUT_MS);
    expect(value.BOOK_CATALOG_TIMEOUT_MS).toBe(DEFAULT_BOOK_CATALOG_TIMEOUT_MS);
    expect(value.ACTIVITY_CONSUMER_ENABLED).toBe(false);
  });

  it('rejects a missing social database URL', () => {
    const { error } = envValidationSchema.validate(
      validEnv({ SOCIAL_DATABASE_URL: undefined }),
    );
    expect(error).toBeDefined();
  });

  it('requires USER_SERVICE_URL', () => {
    const { error } = envValidationSchema.validate(
      validEnv({ USER_SERVICE_URL: undefined }),
    );
    expect(error).toBeDefined();
  });

  it('normalizes escaped newlines in PEM keys', () => {
    const pem = generateP256PublicKeyPem();
    const escaped = pem.replace(/\n/g, '\\n');
    const normalized = normalizePemKey(escaped);
    expect(normalized.includes('\\n')).toBe(false);
  });
});