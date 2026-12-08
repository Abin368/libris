import { generateKeyPairSync } from 'node:crypto';

import {
  generateTestKeyPair,
  toEnvValue,
} from '../../test/support/jwt-test-keys.js';
import {
  DEFAULT_DISCOVERY_CACHE_TTL_SECONDS,
  DEFAULT_GOOGLE_BOOKS_TIMEOUT_MS,
  DEFAULT_JWT_AUDIENCE,
  DEFAULT_JWT_ISSUER,
  DEFAULT_RABBITMQ_EXCHANGE,
  envValidationSchema,
  normalizePemKey,
} from './env.validation.js';

const RABBITMQ_URL_VALUE = 'amqp://user:rabbitpw@localhost:5672';

const URL_VALUE = 'postgresql://user:pw@localhost:5435/book_db?schema=public';
const { publicKeyPem: PUBLIC_KEY } = generateTestKeyPair();

const validate = (overrides: Record<string, unknown> = {}) =>
  envValidationSchema.validate(
    {
      BOOK_DATABASE_URL: URL_VALUE,
      JWT_ACCESS_PUBLIC_KEY: PUBLIC_KEY,
      ...overrides,
    },
    // The same options @nestjs/config uses: shared root .env variables are allowed.
    { abortEarly: false, allowUnknown: true },
  );

describe('envValidationSchema', () => {
  it('applies defaults: development and port 3003', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.NODE_ENV).toBe('development');
    expect(value.PORT).toBe(3003);
  });

  it('accepts a configured port (as a string from the environment)', () => {
    const { error, value } = validate({ PORT: '4000' });

    expect(error).toBeUndefined();
    expect(value.PORT).toBe(4000);
  });

  it.each([0, 65536, 'abc', 1.5])('rejects PORT=%s', (port) => {
    expect(validate({ PORT: port }).error).toBeDefined();
  });

  it.each(['development', 'test', 'production'])(
    'accepts NODE_ENV=%s',
    (env) => {
      expect(validate({ NODE_ENV: env }).error).toBeUndefined();
    },
  );

  it('rejects an unknown NODE_ENV', () => {
    expect(validate({ NODE_ENV: 'staging' }).error).toBeDefined();
  });

  it('requires BOOK_DATABASE_URL', () => {
    const { error } = validate({ BOOK_DATABASE_URL: undefined });

    expect(error?.message).toContain('"BOOK_DATABASE_URL" is required');
  });

  it('accepts postgres:// and postgresql:// URLs', () => {
    expect(
      validate({ BOOK_DATABASE_URL: 'postgres://u:p@db:5432/book_db' }).error,
    ).toBeUndefined();
    expect(validate().error).toBeUndefined();
  });

  it.each([
    'not a url',
    'mysql://user:pw@localhost:3306/book_db',
    'postgresql://user:pw@localhost:5435',
    'postgresql://user:pw@localhost:5435/',
  ])(
    'rejects the invalid database URL %s without echoing credentials',
    (url) => {
      const { error } = validate({ BOOK_DATABASE_URL: url });

      expect(error?.message).toContain('postgresql:// connection URL');
      expect(error?.message).not.toContain('pw@');
      expect(error?.message).not.toContain(url);
    },
  );

  it('ignores unrelated variables shared through the root .env', () => {
    const { error } = validate({
      AUTH_DATABASE_URL: 'postgresql://user:pw@localhost:5435/auth_db',
      USER_DATABASE_URL: 'postgresql://user:pw@localhost:5435/user_db',
      POSTGRES_PASSWORD: 'secret',
    });

    expect(error).toBeUndefined();
  });
});

describe('envValidationSchema (JWT verification settings)', () => {
  it('applies the issuer and audience defaults', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.JWT_ISSUER).toBe(DEFAULT_JWT_ISSUER);
    expect(value.JWT_AUDIENCE).toBe(DEFAULT_JWT_AUDIENCE);
    expect(DEFAULT_JWT_ISSUER).toBe('libris-auth');
    expect(DEFAULT_JWT_AUDIENCE).toBe('libris-api');
  });

  it('accepts configured issuer and audience values', () => {
    const { error, value } = validate({
      JWT_ISSUER: ' custom-issuer ',
      JWT_AUDIENCE: 'custom-audience',
    });

    expect(error).toBeUndefined();
    expect(value.JWT_ISSUER).toBe('custom-issuer');
    expect(value.JWT_AUDIENCE).toBe('custom-audience');
  });

  it.each(['JWT_ISSUER', 'JWT_AUDIENCE'])('rejects an empty %s', (name) => {
    expect(validate({ [name]: '' }).error).toBeDefined();
    expect(validate({ [name]: '   ' }).error).toBeDefined();
  });

  it('requires JWT_ACCESS_PUBLIC_KEY', () => {
    const { error } = validate({ JWT_ACCESS_PUBLIC_KEY: undefined });

    expect(error?.message).toContain('"JWT_ACCESS_PUBLIC_KEY" is required');
  });

  it('accepts an EC P-256 public key with real newlines', () => {
    const { error, value } = validate({ JWT_ACCESS_PUBLIC_KEY: PUBLIC_KEY });

    expect(error).toBeUndefined();
    expect(value.JWT_ACCESS_PUBLIC_KEY).toBe(PUBLIC_KEY.trim());
  });

  it('accepts escaped \\n and \\r\\n newlines and normalizes them', () => {
    const escaped = toEnvValue(PUBLIC_KEY);
    const escapedCrlf = PUBLIC_KEY.trim().replace(/\n/g, '\\r\\n');
    const realCrlf = PUBLIC_KEY.trim().replace(/\n/g, '\r\n');

    for (const input of [escaped, escapedCrlf, realCrlf]) {
      const { error, value } = validate({ JWT_ACCESS_PUBLIC_KEY: input });

      expect(error).toBeUndefined();
      expect(value.JWT_ACCESS_PUBLIC_KEY).toBe(PUBLIC_KEY.trim());
    }
    expect(normalizePemKey(escaped)).toBe(PUBLIC_KEY.trim());
  });

  it('rejects a private key (the service must never hold signing material)', () => {
    const { privateKey } = generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
    });
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const ecPrivatePem = privateKey.export({ type: 'sec1', format: 'pem' });

    for (const pem of [privatePem, ecPrivatePem]) {
      const { error } = validate({ JWT_ACCESS_PUBLIC_KEY: pem });

      expect(error?.message).toContain('public key in PEM format');
      expect(error?.message).not.toContain('BEGIN');
    }
  });

  it.each([
    ['a placeholder', 'change-me'],
    ['plain text', 'not a key'],
    [
      'an empty-bodied PEM',
      '-----BEGIN PUBLIC KEY-----\n-----END PUBLIC KEY-----',
    ],
    [
      'a corrupt PEM body',
      '-----BEGIN PUBLIC KEY-----\nQUJDREVGRw==\n-----END PUBLIC KEY-----',
    ],
    [
      'a PEM with a private key header',
      '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----',
    ],
  ])('rejects %s', (_name, value) => {
    const { error } = validate({ JWT_ACCESS_PUBLIC_KEY: value });

    expect(error).toBeDefined();
    expect(error?.message).not.toContain(value);
  });

  it.each([
    ['an RSA key', () => generateKeyPairSync('rsa', { modulusLength: 2048 })],
    ['an Ed25519 key', () => generateKeyPairSync('ed25519')],
    [
      'a P-384 EC key',
      () => generateKeyPairSync('ec', { namedCurve: 'secp384r1' }),
    ],
    [
      'a secp256k1 EC key',
      () => generateKeyPairSync('ec', { namedCurve: 'secp256k1' }),
    ],
  ])('rejects %s', (_name, generate) => {
    const pem = generate().publicKey.export({ type: 'spki', format: 'pem' });

    const { error } = validate({ JWT_ACCESS_PUBLIC_KEY: pem });

    expect(error?.message).toContain('EC P-256 (prime256v1) public key');
    expect(error?.message).not.toContain('BEGIN');
  });

  it('never echoes key material in validation errors', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const rsaPem = rsa.publicKey.export({
      type: 'spki',
      format: 'pem',
    }) as string;
    const privatePem = generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
    }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    const corrupted = PUBLIC_KEY.replace(/.$/m, '!');

    for (const input of [rsaPem, privatePem, corrupted]) {
      const { error } = validate({ JWT_ACCESS_PUBLIC_KEY: input });

      expect(error).toBeDefined();
      const body = input.split('\n')[1] ?? input;
      expect(error?.message).not.toContain(body);
      expect(error?.message).not.toContain('BEGIN');
      expect(error?.message).toBe(
        '"JWT_ACCESS_PUBLIC_KEY" must be a valid EC P-256 (prime256v1) public key in PEM format',
      );
    }
  });

  it('does not define any private-key setting', () => {
    const keys = Object.keys(envValidationSchema.describe().keys ?? {});

    expect(keys.filter((key) => /PRIVATE|SECRET/i.test(key))).toEqual([]);
  });
});

describe('envValidationSchema (Google Books settings)', () => {
  it('applies the empty API key and timeout defaults', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.GOOGLE_BOOKS_API_KEY).toBe('');
    expect(value.GOOGLE_BOOKS_TIMEOUT_MS).toBe(DEFAULT_GOOGLE_BOOKS_TIMEOUT_MS);
    expect(DEFAULT_GOOGLE_BOOKS_TIMEOUT_MS).toBe(5000);
    expect(value.DISCOVERY_CACHE_TTL_SECONDS).toBe(
      DEFAULT_DISCOVERY_CACHE_TTL_SECONDS,
    );
    expect(DEFAULT_DISCOVERY_CACHE_TTL_SECONDS).toBe(300);
  });

  it('accepts an optional API key and a configured timeout', () => {
    const { error, value } = validate({
      GOOGLE_BOOKS_API_KEY: ' key-value ',
      GOOGLE_BOOKS_TIMEOUT_MS: '1500',
      DISCOVERY_CACHE_TTL_SECONDS: '120',
    });

    expect(error).toBeUndefined();
    expect(value.GOOGLE_BOOKS_API_KEY).toBe('key-value');
    expect(value.GOOGLE_BOOKS_TIMEOUT_MS).toBe(1500);
    expect(value.DISCOVERY_CACHE_TTL_SECONDS).toBe(120);
  });

  it.each([99, 60_001, 1.5, 'abc'])(
    'rejects GOOGLE_BOOKS_TIMEOUT_MS=%s',
    (timeout) => {
      expect(validate({ GOOGLE_BOOKS_TIMEOUT_MS: timeout }).error).toBeDefined();
    },
  );

  it.each([-1, 86_401, 1.5, 'abc'])(
    'rejects DISCOVERY_CACHE_TTL_SECONDS=%s',
    (ttl) => {
      expect(
        validate({ DISCOVERY_CACHE_TTL_SECONDS: ttl }).error,
      ).toBeDefined();
    },
  );
});

describe('envValidationSchema (outbox publisher and RabbitMQ settings)', () => {
  it('leaves the publisher off by default with outbox defaults', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.OUTBOX_PUBLISHER_ENABLED).toBe(false);
    expect(value.RABBITMQ_EXCHANGE).toBe(DEFAULT_RABBITMQ_EXCHANGE);
    expect(value.OUTBOX_BATCH_SIZE).toBe(50);
  });

  it('requires RABBITMQ_URL when OUTBOX_PUBLISHER_ENABLED is true', () => {
    const { error } = validate({
      OUTBOX_PUBLISHER_ENABLED: true,
      RABBITMQ_URL: undefined,
    });

    expect(error?.message).toContain('"RABBITMQ_URL" is required');
  });

  it('accepts a valid RabbitMQ URL when the publisher is enabled', () => {
    const { error, value } = validate({
      OUTBOX_PUBLISHER_ENABLED: true,
      RABBITMQ_URL: RABBITMQ_URL_VALUE,
    });

    expect(error).toBeUndefined();
    expect(value.RABBITMQ_URL).toBe(RABBITMQ_URL_VALUE);
  });

  it('rejects publish timeout not below lease', () => {
    const { error } = validate({
      OUTBOX_LEASE_MS: 10_000,
      OUTBOX_PUBLISH_TIMEOUT_MS: 10_000,
    });

    expect(error?.message).toContain(
      '"OUTBOX_PUBLISH_TIMEOUT_MS" must be less than OUTBOX_LEASE_MS',
    );
  });
});
