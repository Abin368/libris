import { generateKeyPairSync } from 'node:crypto';

import {
  DEFAULT_JWT_AUDIENCE,
  DEFAULT_JWT_ISSUER,
  DEFAULT_RABBITMQ_EXCHANGE,
  envValidationSchema,
} from './env.validation.js';

const RABBITMQ_URL_VALUE = 'amqp://user:rabbitpw@localhost:5672';

const { privateKey: p256PrivateKeyPem, publicKey: p256PublicKeyPem } =
  generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });

const { privateKey: p256ServicePrivateKeyPem } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const { privateKey: p384PrivateKeyPem } = generateKeyPairSync('ec', {
  namedCurve: 'secp384r1',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const { privateKey: rsaPrivateKeyPem } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const TEST_OTP_PEPPER = 'unit-test-otp-pepper-32chars-min!!';

const validate = (overrides: Record<string, unknown> = {}) =>
  envValidationSchema.validate(
    {
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: 5435,
      AUTH_DATABASE_URL: 'postgresql://user:pw@localhost:5435/auth_db',
      JWT_ACCESS_PRIVATE_KEY: p256PrivateKeyPem,
      OTP_HASH_PEPPER: TEST_OTP_PEPPER,
      ...overrides,
    },
    { abortEarly: false },
  );

describe('envValidationSchema (JWT / refresh settings)', () => {
  it('applies secure defaults: issuer, audience, 15 minute access tokens, 7 day sessions, /auth cookie path', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.JWT_ISSUER).toBe(DEFAULT_JWT_ISSUER);
    expect(value.JWT_AUDIENCE).toBe(DEFAULT_JWT_AUDIENCE);
    expect(value.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(value.REFRESH_TOKEN_TTL_SECONDS).toBe(604_800);
    expect(value.REFRESH_COOKIE_PATH).toBe('/auth');
    expect(value.PASSWORD_RESET_OTP_TTL_SECONDS).toBe(300);
    expect(value.PASSWORD_RESET_RESEND_COOLDOWN_SECONDS).toBe(60);
    expect(value.PASSWORD_RESET_MAX_ATTEMPTS).toBe(5);
    expect(value.EMAIL_PROVIDER).toBe('console');
  });

  it('requires JWT_ACCESS_PRIVATE_KEY', () => {
    const { error } = validate({ JWT_ACCESS_PRIVATE_KEY: undefined });

    expect(error?.message).toContain('"JWT_ACCESS_PRIVATE_KEY" is required');
  });

  it('requires OTP_HASH_PEPPER of at least 32 characters', () => {
    const { error } = validate({ OTP_HASH_PEPPER: 'too-short' });

    expect(error?.message).toContain('OTP_HASH_PEPPER');
  });

  it('accepts an EC P-256 private key with escaped \\n newlines and normalizes it', () => {
    const escaped = p256PrivateKeyPem.trim().replace(/\n/g, '\\n');

    const { error, value } = validate({ JWT_ACCESS_PRIVATE_KEY: escaped });

    expect(error).toBeUndefined();
    expect(value.JWT_ACCESS_PRIVATE_KEY).toContain('\n');
    expect(value.JWT_ACCESS_PRIVATE_KEY).not.toContain('\\n');
  });

  it('rejects a placeholder or dev key in development and production without echoing it', () => {
    const placeholder =
      '-----BEGIN PRIVATE KEY-----\\nchange-me-generate-an-ec-p256-private-key\\n-----END PRIVATE KEY-----';

    for (const nodeEnv of ['development', 'production']) {
      const { error } = validate({
        NODE_ENV: nodeEnv,
        JWT_ACCESS_PRIVATE_KEY: placeholder,
      });

      expect(error?.message).toContain('placeholder');
      expect(error?.message).not.toContain('change-me');
      expect(error?.message).not.toContain(placeholder);
    }
  });

  it.each([
    ['non-PEM text', 'not-a-valid-private-key-material'],
    ['a public key instead of a private key', p256PublicKeyPem],
    ['an EC key on the wrong curve (P-384)', p384PrivateKeyPem],
    ['an RSA private key', rsaPrivateKeyPem],
  ])('rejects %s without echoing key material', (_label, invalidKey) => {
    const { error } = validate({ JWT_ACCESS_PRIVATE_KEY: invalidKey });

    expect(error?.message).toContain('EC P-256 (prime256v1) private key');
    const bodySnippet = invalidKey.split('\n')[1] ?? invalidKey;
    expect(error?.message).not.toContain(bodySnippet);
  });

  it.each([
    ['JWT_ISSUER', ''],
    ['JWT_ISSUER', '   '],
    ['JWT_AUDIENCE', ''],
    ['JWT_AUDIENCE', '   '],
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
      JWT_ISSUER: 'custom-issuer',
      JWT_AUDIENCE: 'custom-audience',
      JWT_ACCESS_TTL_SECONDS: '600',
      REFRESH_TOKEN_TTL_SECONDS: '86400',
      REFRESH_COOKIE_PATH: '/api/auth',
    });

    expect(error).toBeUndefined();
    expect(value.JWT_ISSUER).toBe('custom-issuer');
    expect(value.JWT_AUDIENCE).toBe('custom-audience');
    expect(value.JWT_ACCESS_TTL_SECONDS).toBe(600);
    expect(value.REFRESH_TOKEN_TTL_SECONDS).toBe(86_400);
    expect(value.REFRESH_COOKIE_PATH).toBe('/api/auth');
  });

  it('defaults S2S settings and allows empty local configuration', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.JWT_SERVICE_PRIVATE_KEY).toBe('');
    expect(value.JWT_SERVICE_AUDIENCE).toBe('libris-internal');
    expect(value.JWT_SERVICE_TTL_SECONDS).toBe(300);
    expect(value.S2S_NOTIFICATION_CLIENT_ID).toBe('');
  });

  it('requires S2S private key and client credentials in production', () => {
    const { error } = validate({
      NODE_ENV: 'production',
      JWT_SERVICE_PRIVATE_KEY: '',
      S2S_NOTIFICATION_CLIENT_ID: '',
      S2S_NOTIFICATION_CLIENT_SECRET_HASH: '',
    });

    expect(error?.message).toMatch(/JWT_SERVICE_PRIVATE_KEY|S2S_NOTIFICATION/);
  });

  it('accepts a valid S2S private key and SHA-256 client secret hash', () => {
    const { error, value } = validate({
      JWT_SERVICE_PRIVATE_KEY: p256ServicePrivateKeyPem,
      S2S_NOTIFICATION_CLIENT_ID: 'notification-client',
      S2S_NOTIFICATION_CLIENT_SECRET_HASH: 'a'.repeat(64),
    });

    expect(error).toBeUndefined();
    expect(value.JWT_SERVICE_PRIVATE_KEY).toContain('BEGIN PRIVATE KEY');
    expect(value.S2S_NOTIFICATION_CLIENT_ID).toBe('notification-client');
  });

  it('rejects identical user and service private keys', () => {
    const { error } = validate({
      JWT_SERVICE_PRIVATE_KEY: p256PrivateKeyPem,
      S2S_NOTIFICATION_CLIENT_ID: 'notification-client',
      S2S_NOTIFICATION_CLIENT_SECRET_HASH: 'a'.repeat(64),
    });

    expect(error?.message).toMatch(
      /JWT_SERVICE_PRIVATE_KEY must be distinct from JWT_ACCESS_PRIVATE_KEY/,
    );
    expect(error?.message).not.toMatch(/BEGIN PRIVATE KEY/);
  });

  it('rejects equivalent PEM formatting of the same service key as the user key', () => {
    const reformatted = `  ${p256PrivateKeyPem.trim().replace(/\n/g, '\n\n  ')}  `;
    const { error } = validate({
      JWT_SERVICE_PRIVATE_KEY: reformatted,
      S2S_NOTIFICATION_CLIENT_ID: 'notification-client',
      S2S_NOTIFICATION_CLIENT_SECRET_HASH: 'a'.repeat(64),
    });

    expect(error?.message).toMatch(
      /JWT_SERVICE_PRIVATE_KEY must be distinct from JWT_ACCESS_PRIVATE_KEY/,
    );
  });

  it('accepts a distinct service key even when PEM whitespace differs', () => {
    const reformatted = `  ${p256ServicePrivateKeyPem.trim().replace(/\n/g, '\n\n  ')}  `;
    const { error, value } = validate({
      JWT_SERVICE_PRIVATE_KEY: reformatted,
      S2S_NOTIFICATION_CLIENT_ID: 'notification-client',
      S2S_NOTIFICATION_CLIENT_SECRET_HASH: 'b'.repeat(64),
    });

    expect(error).toBeUndefined();
    expect(value.JWT_SERVICE_PRIVATE_KEY).toContain('BEGIN PRIVATE KEY');
  });
});

describe('envValidationSchema (outbox publisher and RabbitMQ settings)', () => {
  it('leaves the publisher off by default and applies outbox defaults', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      OUTBOX_PUBLISHER_ENABLED: false,
      RABBITMQ_EXCHANGE: 'libris.events',
      OUTBOX_POLL_INTERVAL_MS: 1000,
      OUTBOX_BATCH_SIZE: 50,
      OUTBOX_LEASE_MS: 30_000,
      OUTBOX_MAX_RETRIES: 10,
      OUTBOX_RETRY_BASE_DELAY_MS: 1000,
      OUTBOX_RETRY_MAX_DELAY_MS: 60_000,
      OUTBOX_CONNECT_TIMEOUT_MS: 5000,
      OUTBOX_PUBLISH_TIMEOUT_MS: 5000,
      RABBITMQ_HEARTBEAT_SEC: 30,
    });
    expect(DEFAULT_RABBITMQ_EXCHANGE).toBe('libris.events');
  });

  it('requires RABBITMQ_URL when the publisher is enabled', () => {
    const { error } = validate({
      OUTBOX_PUBLISHER_ENABLED: 'true',
      RABBITMQ_URL: undefined,
    });

    expect(error?.message).toContain('"RABBITMQ_URL" is required');
  });

  it('accepts a valid amqp URL and rejects http URLs without echoing credentials', () => {
    const { error, value } = validate({ RABBITMQ_URL: RABBITMQ_URL_VALUE });

    expect(error).toBeUndefined();
    expect(value.RABBITMQ_URL).toBe(RABBITMQ_URL_VALUE);

    const invalid = validate({
      RABBITMQ_URL: 'http://admin:supersecretpw@localhost:5672',
    });
    expect(invalid.error?.message).toContain('amqp:// or amqps://');
    expect(invalid.error?.message).not.toContain('supersecretpw');
  });

  it('rejects OUTBOX_RETRY_MAX_DELAY_MS below OUTBOX_RETRY_BASE_DELAY_MS', () => {
    const { error } = validate({
      OUTBOX_RETRY_BASE_DELAY_MS: 5000,
      OUTBOX_RETRY_MAX_DELAY_MS: 4000,
    });

    expect(error?.message).toBe(
      '"OUTBOX_RETRY_MAX_DELAY_MS" must be greater than or equal to OUTBOX_RETRY_BASE_DELAY_MS',
    );
  });

  it('requires OUTBOX_PUBLISH_TIMEOUT_MS to be strictly less than OUTBOX_LEASE_MS', () => {
    const { error } = validate({
      OUTBOX_LEASE_MS: 10_000,
      OUTBOX_PUBLISH_TIMEOUT_MS: 10_000,
    });

    expect(error?.message).toBe(
      '"OUTBOX_PUBLISH_TIMEOUT_MS" must be less than OUTBOX_LEASE_MS',
    );
  });
});
