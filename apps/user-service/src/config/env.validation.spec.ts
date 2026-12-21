import { generateKeyPairSync } from 'node:crypto';

import {
  generateTestKeyPair,
  toEnvValue,
} from '../../test/support/jwt-test-keys.js';
import {
  DEFAULT_JWT_AUDIENCE,
  DEFAULT_JWT_ISSUER,
  DEFAULT_PROFILE_PROVISIONING_DLQ,
  DEFAULT_PROFILE_PROVISIONING_MAX_RETRIES,
  DEFAULT_PROFILE_PROVISIONING_PREFETCH,
  DEFAULT_PROFILE_PROVISIONING_QUEUE,
  DEFAULT_PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS,
  DEFAULT_PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS,
  DEFAULT_PROFILE_PROVISIONING_SHUTDOWN_TIMEOUT_MS,
  DEFAULT_RABBITMQ_EXCHANGE,
  envValidationSchema,
  normalizePemKey,
} from './env.validation.js';

const URL_VALUE = 'postgresql://user:pw@localhost:5435/user_db?schema=public';
const RABBITMQ_URL_VALUE = 'amqp://user:rabbitpw@localhost:5672';
const { publicKeyPem: PUBLIC_KEY } = generateTestKeyPair();

// The publisher is opt-in (off by default), so the RabbitMQ URL is not required
// by default; it is still supplied here and tests that enable the publisher set
// OUTBOX_PUBLISHER_ENABLED explicitly.
const validate = (overrides: Record<string, unknown> = {}) =>
  envValidationSchema.validate(
    {
      USER_DATABASE_URL: URL_VALUE,
      JWT_ACCESS_PUBLIC_KEY: PUBLIC_KEY,
      RABBITMQ_URL: RABBITMQ_URL_VALUE,
      ...overrides,
    },
    // The same options @nestjs/config uses: shared root .env variables are allowed.
    { abortEarly: false, allowUnknown: true },
  );

describe('envValidationSchema', () => {
  it('applies defaults: development and port 3002', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.NODE_ENV).toBe('development');
    expect(value.PORT).toBe(3002);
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

  it('requires USER_DATABASE_URL', () => {
    const { error } = validate({ USER_DATABASE_URL: undefined });

    expect(error?.message).toContain('"USER_DATABASE_URL" is required');
  });

  it('accepts postgres:// and postgresql:// URLs', () => {
    expect(
      validate({ USER_DATABASE_URL: 'postgres://u:p@db:5432/user_db' }).error,
    ).toBeUndefined();
    expect(validate().error).toBeUndefined();
  });

  it.each([
    'not a url',
    'mysql://user:pw@localhost:3306/user_db',
    'postgresql://user:pw@localhost:5435',
    'postgresql://user:pw@localhost:5435/',
  ])(
    'rejects the invalid database URL %s without echoing credentials',
    (url) => {
      const { error } = validate({ USER_DATABASE_URL: url });

      expect(error?.message).toContain('postgresql:// connection URL');
      expect(error?.message).not.toContain('pw@');
    },
  );

  it('ignores unrelated variables shared through the root .env', () => {
    const { error } = validate({
      AUTH_DATABASE_URL: 'postgresql://user:pw@localhost:5435/auth_db',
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
    expect(validate({ JWT_ACCESS_PUBLIC_KEY: value }).error).toBeDefined();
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

describe('envValidationSchema (outbox publisher and RabbitMQ settings)', () => {
  describe('defaults', () => {
    it('leaves the publisher off (opt-in) and applies every default', () => {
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
      });
      expect(DEFAULT_RABBITMQ_EXCHANGE).toBe('libris.events');
    });

    it('converts numeric and boolean values given as strings', () => {
      const { error, value } = validate({
        OUTBOX_PUBLISHER_ENABLED: 'true',
        OUTBOX_POLL_INTERVAL_MS: '250',
        OUTBOX_BATCH_SIZE: '10',
        RABBITMQ_EXCHANGE: ' custom.events ',
      });

      expect(error).toBeUndefined();
      expect(value.OUTBOX_PUBLISHER_ENABLED).toBe(true);
      expect(value.OUTBOX_POLL_INTERVAL_MS).toBe(250);
      expect(value.OUTBOX_BATCH_SIZE).toBe(10);
      expect(value.RABBITMQ_EXCHANGE).toBe('custom.events');
    });
  });

  describe('RABBITMQ_URL', () => {
    it.each([
      'amqp://user:pw@localhost:5672',
      'amqps://user:pw@broker.example.com:5671/vhost',
      'amqp://localhost',
    ])('accepts the valid URL %s', (url) => {
      const { error, value } = validate({ RABBITMQ_URL: url });

      expect(error).toBeUndefined();
      expect(value.RABBITMQ_URL).toBe(url);
    });

    it('is not required when OUTBOX_PUBLISHER_ENABLED is unset (opt-in default)', () => {
      const { error, value } = validate({ RABBITMQ_URL: undefined });

      expect(error).toBeUndefined();
      expect(value.OUTBOX_PUBLISHER_ENABLED).toBe(false);
      expect(value.RABBITMQ_URL).toBeUndefined();
    });

    it('does not enable the publisher just because RABBITMQ_URL is set', () => {
      const { error, value } = validate({ RABBITMQ_URL: RABBITMQ_URL_VALUE });

      expect(error).toBeUndefined();
      expect(value.OUTBOX_PUBLISHER_ENABLED).toBe(false);
    });

    it('is required when the publisher is explicitly enabled', () => {
      const { error } = validate({
        OUTBOX_PUBLISHER_ENABLED: 'true',
        RABBITMQ_URL: undefined,
      });

      expect(error?.message).toContain('"RABBITMQ_URL" is required');
    });

    it('is required when the provisioning consumer is enabled', () => {
      const { error } = validate({
        PROFILE_PROVISIONING_CONSUMER_ENABLED: 'true',
        RABBITMQ_URL: undefined,
      });

      expect(error?.message).toContain('"RABBITMQ_URL" is required');
    });

    it('rejects an empty value when the publisher is enabled', () => {
      expect(
        validate({ OUTBOX_PUBLISHER_ENABLED: true, RABBITMQ_URL: '' }).error,
      ).toBeDefined();
    });

    it('rejects an empty value when the provisioning consumer is enabled', () => {
      expect(
        validate({
          PROFILE_PROVISIONING_CONSUMER_ENABLED: true,
          RABBITMQ_URL: '',
        }).error,
      ).toBeDefined();
    });

    it.each([undefined, ''])(
      'may be missing or empty (%j) when the publisher is disabled',
      (url) => {
        const { error, value } = validate({
          OUTBOX_PUBLISHER_ENABLED: false,
          RABBITMQ_URL: url,
        });

        expect(error).toBeUndefined();
        expect(value.OUTBOX_PUBLISHER_ENABLED).toBe(false);
      },
    );

    it.each([
      'not a url',
      'http://user:pw@localhost:5672',
      'https://user:pw@localhost:5672',
      'rabbitmq://user:pw@localhost:5672',
      'postgresql://user:pw@localhost:5435/user_db',
      'amqp://',
      'localhost:5672',
    ])('rejects the invalid URL %s without echoing it', (url) => {
      const { error } = validate({ RABBITMQ_URL: url });

      expect(error?.message).toBe(
        '"RABBITMQ_URL" must be an amqp:// or amqps:// connection URL with a host',
      );
    });

    it('still checks a supplied value when the publisher is disabled', () => {
      const { error } = validate({
        OUTBOX_PUBLISHER_ENABLED: false,
        RABBITMQ_URL: 'http://user:pw@localhost:5672',
      });

      expect(error?.message).toContain('amqp:// or amqps://');
      expect(error?.message).not.toContain('pw@');
    });

    it('never echoes credentials in validation errors', () => {
      for (const url of [
        'http://admin:supersecretpw@localhost:5672',
        'amqp://admin:supersecretpw@',
        'admin:supersecretpw@localhost',
      ]) {
        const { error } = validate({ RABBITMQ_URL: url });

        expect(error).toBeDefined();
        expect(error?.message).not.toContain('supersecretpw');
        expect(error?.message).not.toContain('admin');
      }
    });
  });

  describe('publisher disabled (e.g. NODE_ENV=test)', () => {
    it.each([false, 'false'])(
      'needs no RabbitMQ configuration when OUTBOX_PUBLISHER_ENABLED=%j',
      (enabled) => {
        const { error, value } = envValidationSchema.validate(
          {
            NODE_ENV: 'test',
            USER_DATABASE_URL: URL_VALUE,
            JWT_ACCESS_PUBLIC_KEY: PUBLIC_KEY,
            OUTBOX_PUBLISHER_ENABLED: enabled,
          },
          { abortEarly: false, allowUnknown: true },
        );

        expect(error).toBeUndefined();
        expect(value.NODE_ENV).toBe('test');
        expect(value.OUTBOX_PUBLISHER_ENABLED).toBe(false);
        expect(value.RABBITMQ_URL).toBeUndefined();
      },
    );

    it('still applies the other defaults', () => {
      const { value } = validate({
        OUTBOX_PUBLISHER_ENABLED: false,
        RABBITMQ_URL: undefined,
      });

      expect(value.RABBITMQ_EXCHANGE).toBe('libris.events');
      expect(value.OUTBOX_BATCH_SIZE).toBe(50);
    });

    it('rejects a value that is not a boolean', () => {
      expect(
        validate({ OUTBOX_PUBLISHER_ENABLED: 'maybe' }).error,
      ).toBeDefined();
    });
  });

  describe('RABBITMQ_EXCHANGE', () => {
    it.each(['', '   ', 'a'.repeat(129)])('rejects %j', (exchange) => {
      expect(validate({ RABBITMQ_EXCHANGE: exchange }).error).toBeDefined();
    });

    it('accepts 128 characters', () => {
      expect(
        validate({ RABBITMQ_EXCHANGE: 'a'.repeat(128) }).error,
      ).toBeUndefined();
    });
  });

  describe.each([
    ['OUTBOX_POLL_INTERVAL_MS', 100, 60_000],
    ['OUTBOX_BATCH_SIZE', 1, 500],
    ['OUTBOX_LEASE_MS', 5000, 600_000],
    ['OUTBOX_MAX_RETRIES', 1, 100],
    ['OUTBOX_RETRY_BASE_DELAY_MS', 100, 60_000],
    ['OUTBOX_RETRY_MAX_DELAY_MS', 1000, 3_600_000],
  ] as const)('%s range', (name, min, max) => {
    it(`accepts the minimum (${min}) and the maximum (${max})`, () => {
      expect(validate({ [name]: min }).error).toBeUndefined();
      expect(validate({ [name]: max }).error).toBeUndefined();
    });

    it.each([
      ['below the minimum', min - 1],
      ['above the maximum', max + 1],
      ['zero', 0],
      ['negative', -1],
      ['not an integer', min + 0.5],
      ['not a number', 'abc'],
    ])('rejects a value %s', (_label, bad) => {
      const { error } = validate({ [name]: bad });

      expect(error).toBeDefined();
      expect(error?.message).toContain(name);
    });
  });

  describe('retry delay ordering', () => {
    it('rejects a maximum delay below the base delay', () => {
      const { error } = validate({
        OUTBOX_RETRY_BASE_DELAY_MS: 5000,
        OUTBOX_RETRY_MAX_DELAY_MS: 4000,
      });

      expect(error?.message).toBe(
        '"OUTBOX_RETRY_MAX_DELAY_MS" must be greater than or equal to OUTBOX_RETRY_BASE_DELAY_MS',
      );
    });

    it('accepts the largest base together with the default maximum', () => {
      const { error, value } = validate({
        OUTBOX_RETRY_BASE_DELAY_MS: 60_000,
      });

      expect(error).toBeUndefined();
      expect(value.OUTBOX_RETRY_MAX_DELAY_MS).toBe(60_000);
    });

    it('accepts a maximum equal to the base', () => {
      const { error, value } = validate({
        OUTBOX_RETRY_BASE_DELAY_MS: 5000,
        OUTBOX_RETRY_MAX_DELAY_MS: 5000,
      });

      expect(error).toBeUndefined();
      expect(value.OUTBOX_RETRY_MAX_DELAY_MS).toBe(5000);
    });

    it('accepts a maximum above the base, also given as strings', () => {
      const { error, value } = validate({
        OUTBOX_RETRY_BASE_DELAY_MS: '2000',
        OUTBOX_RETRY_MAX_DELAY_MS: '120000',
      });

      expect(error).toBeUndefined();
      expect(value.OUTBOX_RETRY_BASE_DELAY_MS).toBe(2000);
      expect(value.OUTBOX_RETRY_MAX_DELAY_MS).toBe(120_000);
    });

    it('keeps the range check when the maximum is also below the base', () => {
      const { error } = validate({
        OUTBOX_RETRY_BASE_DELAY_MS: 500,
        OUTBOX_RETRY_MAX_DELAY_MS: 400,
      });

      expect(error).toBeDefined();
    });
  });
});

describe('envValidationSchema (profile provisioning consumer settings)', () => {
  it('leaves the consumer off and applies reconnect defaults', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      PROFILE_PROVISIONING_CONSUMER_ENABLED: false,
      PROFILE_PROVISIONING_QUEUE: DEFAULT_PROFILE_PROVISIONING_QUEUE,
      PROFILE_PROVISIONING_DLQ: DEFAULT_PROFILE_PROVISIONING_DLQ,
      PROFILE_PROVISIONING_PREFETCH: DEFAULT_PROFILE_PROVISIONING_PREFETCH,
      PROFILE_PROVISIONING_MAX_RETRIES: DEFAULT_PROFILE_PROVISIONING_MAX_RETRIES,
      PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS:
        DEFAULT_PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS,
      PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS:
        DEFAULT_PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS,
      PROFILE_PROVISIONING_SHUTDOWN_TIMEOUT_MS:
        DEFAULT_PROFILE_PROVISIONING_SHUTDOWN_TIMEOUT_MS,
    });
  });

  it('leaves the block projection consumer off by default', () => {
    const { error, value } = validate();
    expect(error).toBeUndefined();
    expect(value.BLOCK_PROJECTION_CONSUMER_ENABLED).toBe(false);
    expect(value.BLOCK_PROJECTION_QUEUE).toBe('user-service.block-projection');
  });

  it('requires RABBITMQ_URL when the block projection consumer is enabled', () => {
    const { error } = validate({
      BLOCK_PROJECTION_CONSUMER_ENABLED: 'true',
      RABBITMQ_URL: undefined,
    });
    expect(error?.message).toContain('"RABBITMQ_URL" is required');
  });

  it('rejects reconnect max below base', () => {
    const { error } = validate({
      PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS: 5_000,
      PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS: 1_000,
    });

    expect(error?.message).toContain(
      'PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS',
    );
  });
});

describe('envValidationSchema (publisher connection and publishing settings)', () => {
  it('applies the defaults', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      OUTBOX_CONNECT_TIMEOUT_MS: 5000,
      OUTBOX_PUBLISH_TIMEOUT_MS: 5000,
      OUTBOX_RECONNECT_BASE_DELAY_MS: 1000,
      OUTBOX_RECONNECT_MAX_DELAY_MS: 30_000,
      OUTBOX_SHUTDOWN_TIMEOUT_MS: 10_000,
      RABBITMQ_HEARTBEAT_SEC: 30,
    });
  });

  it('applies the defaults and still needs no RabbitMQ URL when the publisher is disabled', () => {
    const { error, value } = validate({
      OUTBOX_PUBLISHER_ENABLED: false,
      RABBITMQ_URL: undefined,
    });

    expect(error).toBeUndefined();
    expect(value.OUTBOX_PUBLISH_TIMEOUT_MS).toBe(5000);
    expect(value.RABBITMQ_HEARTBEAT_SEC).toBe(30);
    expect(value.RABBITMQ_URL).toBeUndefined();
  });

  it('keeps the existing defaults unchanged', () => {
    const { value } = validate();

    expect(value).toMatchObject({
      OUTBOX_POLL_INTERVAL_MS: 1000,
      OUTBOX_BATCH_SIZE: 50,
      OUTBOX_LEASE_MS: 30_000,
      OUTBOX_MAX_RETRIES: 10,
      OUTBOX_RETRY_BASE_DELAY_MS: 1000,
      OUTBOX_RETRY_MAX_DELAY_MS: 60_000,
    });
  });

  it('converts values given as strings', () => {
    const { error, value } = validate({
      OUTBOX_CONNECT_TIMEOUT_MS: '2000',
      OUTBOX_PUBLISH_TIMEOUT_MS: '1500',
      OUTBOX_RECONNECT_BASE_DELAY_MS: '200',
      OUTBOX_RECONNECT_MAX_DELAY_MS: '4000',
      OUTBOX_SHUTDOWN_TIMEOUT_MS: '3000',
      RABBITMQ_HEARTBEAT_SEC: '15',
    });

    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      OUTBOX_CONNECT_TIMEOUT_MS: 2000,
      OUTBOX_PUBLISH_TIMEOUT_MS: 1500,
      OUTBOX_RECONNECT_BASE_DELAY_MS: 200,
      OUTBOX_RECONNECT_MAX_DELAY_MS: 4000,
      OUTBOX_SHUTDOWN_TIMEOUT_MS: 3000,
      RABBITMQ_HEARTBEAT_SEC: 15,
    });
  });

  describe.each([
    ['OUTBOX_CONNECT_TIMEOUT_MS', 1000, 60_000],
    ['OUTBOX_PUBLISH_TIMEOUT_MS', 500, 60_000],
    ['OUTBOX_RECONNECT_BASE_DELAY_MS', 100, 60_000],
    ['OUTBOX_RECONNECT_MAX_DELAY_MS', 1000, 300_000],
    ['OUTBOX_SHUTDOWN_TIMEOUT_MS', 1000, 60_000],
    ['RABBITMQ_HEARTBEAT_SEC', 5, 300],
  ] as const)('%s range', (name, min, max) => {
    // A lease above every publish timeout and a reconnect maximum above every
    // reconnect base, so only the range under test can fail.
    const base = {
      OUTBOX_LEASE_MS: 600_000,
      OUTBOX_RECONNECT_MAX_DELAY_MS: 300_000,
    };

    it(`accepts the minimum (${min}) and the maximum (${max})`, () => {
      expect(validate({ ...base, [name]: min }).error).toBeUndefined();
      expect(validate({ ...base, [name]: max }).error).toBeUndefined();
    });

    it.each([
      ['below the minimum', min - 1],
      ['above the maximum', max + 1],
      ['zero', 0],
      ['negative', -1],
      ['not an integer', min + 0.5],
      ['not a number', 'abc'],
    ])('rejects a value %s', (_label, bad) => {
      const { error } = validate({ ...base, [name]: bad });

      expect(error).toBeDefined();
      expect(error?.message).toContain(name);
    });
  });

  describe('OUTBOX_PUBLISH_TIMEOUT_MS versus OUTBOX_LEASE_MS', () => {
    it('must be strictly less than the lease', () => {
      const { error } = validate({
        OUTBOX_LEASE_MS: 10_000,
        OUTBOX_PUBLISH_TIMEOUT_MS: 10_000,
      });

      expect(error?.message).toBe(
        '"OUTBOX_PUBLISH_TIMEOUT_MS" must be less than OUTBOX_LEASE_MS',
      );
    });

    it('rejects a publish timeout above the lease', () => {
      expect(
        validate({
          OUTBOX_LEASE_MS: 6000,
          OUTBOX_PUBLISH_TIMEOUT_MS: 7000,
        }).error,
      ).toBeDefined();
    });

    it('accepts a publish timeout one millisecond below the lease', () => {
      const { error, value } = validate({
        OUTBOX_LEASE_MS: 10_000,
        OUTBOX_PUBLISH_TIMEOUT_MS: 9999,
      });

      expect(error).toBeUndefined();
      expect(value.OUTBOX_PUBLISH_TIMEOUT_MS).toBe(9999);
    });

    it('compares against the default lease when none is configured', () => {
      expect(
        validate({ OUTBOX_PUBLISH_TIMEOUT_MS: 29_999 }).error,
      ).toBeUndefined();
      expect(
        validate({ OUTBOX_PUBLISH_TIMEOUT_MS: 30_000 }).error,
      ).toBeDefined();
    });

    it('compares string values numerically', () => {
      expect(
        validate({
          OUTBOX_LEASE_MS: '10000',
          OUTBOX_PUBLISH_TIMEOUT_MS: '9000',
        }).error,
      ).toBeUndefined();
    });

    it('keeps the default valid for the smallest lease instead of violating the rule', () => {
      const { error, value } = validate({ OUTBOX_LEASE_MS: 5000 });

      expect(error).toBeUndefined();
      expect(value.OUTBOX_PUBLISH_TIMEOUT_MS).toBe(4999);
    });

    it('still rejects an explicit publish timeout equal to the smallest lease', () => {
      expect(
        validate({ OUTBOX_LEASE_MS: 5000, OUTBOX_PUBLISH_TIMEOUT_MS: 5000 })
          .error,
      ).toBeDefined();
    });

    it('reports only the lease error when the lease itself is invalid', () => {
      const { error } = validate({ OUTBOX_LEASE_MS: 'abc' });

      expect(error?.message).toContain('"OUTBOX_LEASE_MS"');
      expect(error?.message).not.toContain('OUTBOX_PUBLISH_TIMEOUT_MS');
    });
  });

  describe('reconnect delay ordering', () => {
    it('rejects a maximum below the base', () => {
      const { error } = validate({
        OUTBOX_RECONNECT_BASE_DELAY_MS: 5000,
        OUTBOX_RECONNECT_MAX_DELAY_MS: 4000,
      });

      expect(error?.message).toBe(
        '"OUTBOX_RECONNECT_MAX_DELAY_MS" must be greater than or equal to OUTBOX_RECONNECT_BASE_DELAY_MS',
      );
    });

    it('accepts a maximum equal to the base', () => {
      const { error } = validate({
        OUTBOX_RECONNECT_BASE_DELAY_MS: 5000,
        OUTBOX_RECONNECT_MAX_DELAY_MS: 5000,
      });

      expect(error).toBeUndefined();
    });

    it('derives an unset maximum from a base above the default maximum', () => {
      expect(
        validate({ OUTBOX_RECONNECT_BASE_DELAY_MS: 30_000 }).error,
      ).toBeUndefined();
      // An unset maximum is raised to the base instead of ending up below it.
      const raised = validate({ OUTBOX_RECONNECT_BASE_DELAY_MS: 40_000 });
      expect(raised.error).toBeUndefined();
      expect(raised.value.OUTBOX_RECONNECT_MAX_DELAY_MS).toBe(40_000);
      expect(
        validate({
          OUTBOX_RECONNECT_BASE_DELAY_MS: 40_000,
          OUTBOX_RECONNECT_MAX_DELAY_MS: 39_000,
        }).error,
      ).toBeDefined();
      expect(
        validate({
          OUTBOX_RECONNECT_BASE_DELAY_MS: 40_000,
          OUTBOX_RECONNECT_MAX_DELAY_MS: 40_000,
        }).error,
      ).toBeUndefined();
    });

    it('keeps the range check when the maximum is also below the base', () => {
      expect(
        validate({
          OUTBOX_RECONNECT_BASE_DELAY_MS: 500,
          OUTBOX_RECONNECT_MAX_DELAY_MS: 400,
        }).error,
      ).toBeDefined();
    });
  });

  describe('secret safety', () => {
    it('never echoes the RabbitMQ URL or credentials when a new setting is invalid', () => {
      const { error } = validate({
        RABBITMQ_URL: 'amqp://admin:supersecretpw@localhost:5672',
        OUTBOX_CONNECT_TIMEOUT_MS: 1,
        OUTBOX_PUBLISH_TIMEOUT_MS: 'abc',
        OUTBOX_RECONNECT_BASE_DELAY_MS: 70_000,
        OUTBOX_SHUTDOWN_TIMEOUT_MS: 0,
        RABBITMQ_HEARTBEAT_SEC: 1000,
      });

      expect(error).toBeDefined();
      expect(error?.message).not.toContain('supersecretpw');
      expect(error?.message).not.toContain('admin');
      expect(error?.message).not.toContain('amqp://');
    });
  });
});
