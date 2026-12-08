import { generateKeyPairSync } from 'node:crypto';

import {
  DEFAULT_BOOK_CATALOG_TIMEOUT_MS,
  DEFAULT_JWT_AUDIENCE,
  DEFAULT_JWT_ISSUER,
  DEFAULT_READING_SERVICE_TIMEOUT_MS,
  DEFAULT_RECOMMENDATION_CACHE_TTL_MS,
  DEFAULT_RECOMMENDATION_CONSUMER_QUEUE,
  DEFAULT_RECOMMENDATION_DEFAULT_LIMIT,
  DEFAULT_RECOMMENDATION_MAX_LIMIT,
  DEFAULT_REVIEW_SERVICE_TIMEOUT_MS,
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
    RECOMMENDATION_DATABASE_URL:
      'postgresql://recommendation:unused@127.0.0.1:5435/recommendation_db?schema=public',
    JWT_ACCESS_PUBLIC_KEY: generateP256PublicKeyPem(),
    USER_SERVICE_URL: 'http://localhost:3002',
    READING_SERVICE_URL: 'http://localhost:3005',
    REVIEW_SERVICE_URL: 'http://localhost:3006',
    BOOK_CATALOG_SERVICE_URL: 'http://localhost:3003',
    ...overrides,
  };
}

describe('envValidationSchema', () => {
  it('applies defaults for optional settings', () => {
    const { error, value } = envValidationSchema.validate(validEnv());
    expect(error).toBeUndefined();
    expect(value.PORT).toBe(3008);
    expect(value.JWT_ISSUER).toBe(DEFAULT_JWT_ISSUER);
    expect(value.JWT_AUDIENCE).toBe(DEFAULT_JWT_AUDIENCE);
    expect(value.USER_SERVICE_TIMEOUT_MS).toBe(DEFAULT_USER_SERVICE_TIMEOUT_MS);
    expect(value.READING_SERVICE_TIMEOUT_MS).toBe(
      DEFAULT_READING_SERVICE_TIMEOUT_MS,
    );
    expect(value.REVIEW_SERVICE_TIMEOUT_MS).toBe(
      DEFAULT_REVIEW_SERVICE_TIMEOUT_MS,
    );
    expect(value.BOOK_CATALOG_TIMEOUT_MS).toBe(DEFAULT_BOOK_CATALOG_TIMEOUT_MS);
    expect(value.RECOMMENDATION_CACHE_TTL_MS).toBe(
      DEFAULT_RECOMMENDATION_CACHE_TTL_MS,
    );
    expect(value.RECOMMENDATION_DEFAULT_LIMIT).toBe(
      DEFAULT_RECOMMENDATION_DEFAULT_LIMIT,
    );
    expect(value.RECOMMENDATION_MAX_LIMIT).toBe(DEFAULT_RECOMMENDATION_MAX_LIMIT);
  });

  it('rejects a missing recommendation database URL', () => {
    const { error } = envValidationSchema.validate(
      validEnv({ RECOMMENDATION_DATABASE_URL: undefined }),
    );
    expect(error).toBeDefined();
  });

  it('accepts a valid configuration with consumer disabled', () => {
    const { error, value } = envValidationSchema.validate(validEnv());
    expect(error).toBeUndefined();
    expect(value.RECOMMENDATION_CONSUMER_ENABLED).toBe(false);
    expect(value.RECOMMENDATION_CONSUMER_QUEUE).toBe(
      DEFAULT_RECOMMENDATION_CONSUMER_QUEUE,
    );
  });

  it('requires RABBITMQ_URL when the consumer is enabled', () => {
    const { error } = envValidationSchema.validate(
      validEnv({
        RECOMMENDATION_CONSUMER_ENABLED: true,
        RABBITMQ_URL: undefined,
      }),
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