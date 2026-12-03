import { generateTestKeyPair, toEnvValue } from '../../test/support/jwt-test-keys.js';
import {
  DEFAULT_JWT_AUDIENCE,
  DEFAULT_JWT_ISSUER,
  DEFAULT_NOTIFICATION_CONSUMER_QUEUE,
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
});
