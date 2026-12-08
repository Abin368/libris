import { generateTestKeyPair, toEnvValue } from '../../test/support/jwt-test-keys.js';
import {
  DEFAULT_JWT_AUDIENCE,
  DEFAULT_JWT_ISSUER,
  DEFAULT_NOTIFICATION_CONSUMER_QUEUE,
  DEFAULT_NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS,
  DEFAULT_NOTIFICATION_CONSUMER_RECONNECT_MAX_DELAY_MS,
  DEFAULT_NOTIFICATION_CONSUMER_SHUTDOWN_TIMEOUT_MS,
  envValidationSchema,
} from './env.validation.js';

const keys = generateTestKeyPair();

function validEnv(overrides: Record<string, unknown> = {}) {
  return {
    PORT: 3009,
    NOTIFICATION_DATABASE_URL:
      'postgresql://libris:change-me@localhost:5435/notification_db?schema=public',
    JWT_ACCESS_PUBLIC_KEY: toEnvValue(keys.publicKeyPem),
    JWT_ISSUER: DEFAULT_JWT_ISSUER,
    JWT_AUDIENCE: DEFAULT_JWT_AUDIENCE,
    NOTIFICATION_CONSUMER_ENABLED: false,
    ...overrides,
  };
}

describe('notification-service envValidationSchema', () => {
  it('accepts a valid configuration with consumer disabled', () => {
    const { error, value } = envValidationSchema.validate(validEnv());
    expect(error).toBeUndefined();
    expect(value.PORT).toBe(3009);
    expect(value.NOTIFICATION_CONSUMER_QUEUE).toBe(
      DEFAULT_NOTIFICATION_CONSUMER_QUEUE,
    );
    expect(value.NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS).toBe(
      DEFAULT_NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS,
    );
    expect(value.NOTIFICATION_CONSUMER_RECONNECT_MAX_DELAY_MS).toBe(
      DEFAULT_NOTIFICATION_CONSUMER_RECONNECT_MAX_DELAY_MS,
    );
    expect(value.NOTIFICATION_CONSUMER_SHUTDOWN_TIMEOUT_MS).toBe(
      DEFAULT_NOTIFICATION_CONSUMER_SHUTDOWN_TIMEOUT_MS,
    );
  });

  it('rejects reconnect max below reconnect base', () => {
    const { error } = envValidationSchema.validate(
      validEnv({
        NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS: 5_000,
        NOTIFICATION_CONSUMER_RECONNECT_MAX_DELAY_MS: 1_000,
      }),
    );
    expect(error?.message).toMatch(/RECONNECT_MAX_DELAY_MS/i);
  });

  it('requires RABBITMQ_URL when the consumer is enabled', () => {
    const { error } = envValidationSchema.validate(
      validEnv({
        NOTIFICATION_CONSUMER_ENABLED: true,
        RABBITMQ_URL: undefined,
      }),
      { abortEarly: false },
    );
    expect(error).toBeDefined();
  });

  it('accepts amqp URL when the consumer is enabled', () => {
    const { error, value } = envValidationSchema.validate(
      validEnv({
        NOTIFICATION_CONSUMER_ENABLED: true,
        RABBITMQ_URL: 'amqp://libris:change-me@localhost:5672',
      }),
    );
    expect(error).toBeUndefined();
    expect(value.RABBITMQ_URL).toContain('amqp://');
  });

  it('rejects a non-postgres database URL', () => {
    const { error } = envValidationSchema.validate(
      validEnv({
        NOTIFICATION_DATABASE_URL: 'mysql://localhost/notification_db',
      }),
    );
    expect(error).toBeDefined();
  });

  it('allows empty S2S settings outside production', () => {
    const { error, value } = envValidationSchema.validate(validEnv());
    expect(error).toBeUndefined();
    expect(value.AUTH_SERVICE_URL).toBe('');
    expect(value.S2S_CLIENT_ID).toBe('');
    expect(value.S2S_CLIENT_SECRET).toBe('');
  });

  it('accepts complete S2S settings without a service public key', () => {
    const { error, value } = envValidationSchema.validate(
      validEnv({
        AUTH_SERVICE_URL: 'http://127.0.0.1:3001',
        S2S_CLIENT_ID: 'notification-client',
        S2S_CLIENT_SECRET: 'super-secret-value',
      }),
    );
    expect(error).toBeUndefined();
    expect(value.AUTH_SERVICE_URL).toBe('http://127.0.0.1:3001');
    expect(value.S2S_CLIENT_ID).toBe('notification-client');
    expect(value).not.toHaveProperty('JWT_SERVICE_PUBLIC_KEY');
    expect(value).not.toHaveProperty('JWT_SERVICE_AUDIENCE');
  });

  it('rejects AUTH_SERVICE_URL that points at an /api/ gateway path', () => {
    const { error } = envValidationSchema.validate(
      validEnv({
        AUTH_SERVICE_URL: 'http://localhost:3000/api/auth',
        S2S_CLIENT_ID: 'client',
        S2S_CLIENT_SECRET: 'secret',
      }),
    );
    expect(error?.message).toMatch(/gateway/i);
  });

  it('requires complete S2S settings when any one is set', () => {
    const { error } = envValidationSchema.validate(
      validEnv({
        AUTH_SERVICE_URL: 'http://127.0.0.1:3001',
      }),
    );
    expect(error?.message).toMatch(/together/i);
  });

  it('requires S2S settings in production', () => {
    const { error } = envValidationSchema.validate(
      validEnv({
        NODE_ENV: 'production',
      }),
    );
    expect(error?.message).toMatch(/S2S Auth Service settings are required/i);
  });
});
