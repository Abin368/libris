import { generateKeyPairSync } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_BOOK_CATALOG_TIMEOUT_MS,
  DEFAULT_JWT_AUDIENCE,
  DEFAULT_JWT_ISSUER,
  DEFAULT_RABBITMQ_EXCHANGE,
  envValidationSchema,
  normalizePemKey,
} from './env.validation.js';

const RABBITMQ_URL_VALUE = 'amqp://user:rabbitpw@localhost:5672';

function generateP256PublicKeyPem(): string {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return publicKey.export({ type: 'spki', format: 'pem' }).toString();
}

function validEnv(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    READING_DATABASE_URL:
      'postgresql://reading:unused@127.0.0.1:5435/reading_db?schema=public',
    JWT_ACCESS_PUBLIC_KEY: generateP256PublicKeyPem(),
    BOOK_CATALOG_SERVICE_URL: 'http://localhost:3003',
    ...overrides,
  };
}

describe('envValidationSchema', () => {
  it('applies defaults for optional JWT and timeout settings', () => {
    const { error, value } = envValidationSchema.validate(validEnv());
    expect(error).toBeUndefined();
    expect(value.PORT).toBe(3005);
    expect(value.JWT_ISSUER).toBe(DEFAULT_JWT_ISSUER);
    expect(value.JWT_AUDIENCE).toBe(DEFAULT_JWT_AUDIENCE);
    expect(value.BOOK_CATALOG_TIMEOUT_MS).toBe(DEFAULT_BOOK_CATALOG_TIMEOUT_MS);
  });

  it('rejects a missing reading database URL', () => {
    const { error } = envValidationSchema.validate(
      validEnv({ READING_DATABASE_URL: undefined }),
    );
    expect(error).toBeDefined();
  });

  it('rejects an invalid database URL without echoing credentials', () => {
    const { error } = envValidationSchema.validate(
      validEnv({ READING_DATABASE_URL: 'not-a-url' }),
    );
    expect(error).toBeDefined();
    expect(error?.message).not.toMatch(/not-a-url/);
  });

  it('rejects a private key as JWT_ACCESS_PUBLIC_KEY', () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const { error } = envValidationSchema.validate(
      validEnv({ JWT_ACCESS_PUBLIC_KEY: pem }),
    );
    expect(error).toBeDefined();
  });

  it('normalizes escaped newlines in PEM keys', () => {
    const pem = generateP256PublicKeyPem();
    const escaped = pem.replace(/\n/g, '\\n');
    const normalized = normalizePemKey(escaped);
    expect(normalized).toContain('BEGIN PUBLIC KEY');
    expect(normalized.includes('\\n')).toBe(false);
    expect(normalized.split('\n').length).toBeGreaterThan(2);
  });

  it('requires BOOK_CATALOG_SERVICE_URL', () => {
    const { error } = envValidationSchema.validate(
      validEnv({ BOOK_CATALOG_SERVICE_URL: undefined }),
    );
    expect(error).toBeDefined();
  });
});

describe('envValidationSchema (outbox publisher and RabbitMQ settings)', () => {
  it('leaves the publisher off by default with outbox defaults', () => {
    const { error, value } = envValidationSchema.validate(validEnv());
    expect(error).toBeUndefined();
    expect(value.OUTBOX_PUBLISHER_ENABLED).toBe(false);
    expect(value.RABBITMQ_EXCHANGE).toBe(DEFAULT_RABBITMQ_EXCHANGE);
    expect(value.OUTBOX_BATCH_SIZE).toBe(50);
  });

  it('requires RABBITMQ_URL when OUTBOX_PUBLISHER_ENABLED is true', () => {
    const { error } = envValidationSchema.validate(
      validEnv({
        OUTBOX_PUBLISHER_ENABLED: true,
        RABBITMQ_URL: undefined,
      }),
    );
    expect(error?.message).toContain('"RABBITMQ_URL" is required');
  });

  it('accepts a valid RabbitMQ URL when the publisher is enabled', () => {
    const { error, value } = envValidationSchema.validate(
      validEnv({
        OUTBOX_PUBLISHER_ENABLED: true,
        RABBITMQ_URL: RABBITMQ_URL_VALUE,
      }),
    );
    expect(error).toBeUndefined();
    expect(value.RABBITMQ_URL).toBe(RABBITMQ_URL_VALUE);
  });

  it('rejects publish timeout not below lease', () => {
    const { error } = envValidationSchema.validate(
      validEnv({
        OUTBOX_LEASE_MS: 10_000,
        OUTBOX_PUBLISH_TIMEOUT_MS: 10_000,
      }),
    );
    expect(error?.message).toContain(
      '"OUTBOX_PUBLISH_TIMEOUT_MS" must be less than OUTBOX_LEASE_MS',
    );
  });
});
