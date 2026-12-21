import { createPublicKey } from 'node:crypto';

import Joi from 'joi';

/**
 * Validated environment for the User Service. `ConfigService` is typed with
 * this interface so `config.get('PORT', { infer: true })` is a `number`.
 */
export interface EnvironmentVariables {
  // Shared (root .env)
  NODE_ENV: 'development' | 'test' | 'production';

  // Service-specific
  PORT: number;
  USER_DATABASE_URL: string;
  JWT_ACCESS_PUBLIC_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;

  // Transactional outbox publisher (RabbitMQ)
  OUTBOX_PUBLISHER_ENABLED: boolean;

  // Auth UserRegistered.v1 profile provisioning consumer
  PROFILE_PROVISIONING_CONSUMER_ENABLED: boolean;
  PROFILE_PROVISIONING_QUEUE: string;
  PROFILE_PROVISIONING_DLQ: string;
  PROFILE_PROVISIONING_PREFETCH: number;
  PROFILE_PROVISIONING_MAX_RETRIES: number;
  PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS: number;
  PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS: number;
  PROFILE_PROVISIONING_SHUTDOWN_TIMEOUT_MS: number;

  // Social UserBlocked / UserUnblocked block projection consumer
  BLOCK_PROJECTION_CONSUMER_ENABLED: boolean;
  BLOCK_PROJECTION_QUEUE: string;
  BLOCK_PROJECTION_DLQ: string;
  BLOCK_PROJECTION_PREFETCH: number;
  BLOCK_PROJECTION_MAX_RETRIES: number;
  BLOCK_PROJECTION_RECONNECT_BASE_DELAY_MS: number;
  BLOCK_PROJECTION_RECONNECT_MAX_DELAY_MS: number;
  BLOCK_PROJECTION_SHUTDOWN_TIMEOUT_MS: number;

  /** Required when outbox publisher or provisioning consumer is enabled. */
  RABBITMQ_URL?: string;
  RABBITMQ_EXCHANGE: string;
  OUTBOX_POLL_INTERVAL_MS: number;
  OUTBOX_BATCH_SIZE: number;
  OUTBOX_LEASE_MS: number;
  OUTBOX_MAX_RETRIES: number;
  OUTBOX_RETRY_BASE_DELAY_MS: number;
  OUTBOX_RETRY_MAX_DELAY_MS: number;
  OUTBOX_CONNECT_TIMEOUT_MS: number;
  OUTBOX_PUBLISH_TIMEOUT_MS: number;
  OUTBOX_RECONNECT_BASE_DELAY_MS: number;
  OUTBOX_RECONNECT_MAX_DELAY_MS: number;
  OUTBOX_SHUTDOWN_TIMEOUT_MS: number;
  RABBITMQ_HEARTBEAT_SEC: number;
}

export const DEFAULT_JWT_ISSUER = 'libris-auth';
export const DEFAULT_JWT_AUDIENCE = 'libris-api';
export const DEFAULT_RABBITMQ_EXCHANGE = 'libris.events';
export const DEFAULT_PROFILE_PROVISIONING_QUEUE =
  'user-service.profile-provisioning';
export const DEFAULT_PROFILE_PROVISIONING_DLQ =
  'user-service.profile-provisioning.dlq';
export const DEFAULT_PROFILE_PROVISIONING_PREFETCH = 10;
export const DEFAULT_PROFILE_PROVISIONING_MAX_RETRIES = 5;
export const DEFAULT_PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS = 1_000;
export const DEFAULT_PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS = 30_000;
export const DEFAULT_PROFILE_PROVISIONING_SHUTDOWN_TIMEOUT_MS = 10_000;
export const DEFAULT_BLOCK_PROJECTION_QUEUE = 'user-service.block-projection';
export const DEFAULT_BLOCK_PROJECTION_DLQ = 'user-service.block-projection.dlq';
export const DEFAULT_BLOCK_PROJECTION_PREFETCH = 10;
export const DEFAULT_BLOCK_PROJECTION_MAX_RETRIES = 5;
export const DEFAULT_BLOCK_PROJECTION_RECONNECT_BASE_DELAY_MS = 1_000;
export const DEFAULT_BLOCK_PROJECTION_RECONNECT_MAX_DELAY_MS = 30_000;
export const DEFAULT_BLOCK_PROJECTION_SHUTDOWN_TIMEOUT_MS = 10_000;

const REQUIRED_EC_CURVE = 'prime256v1';
const PUBLIC_KEY_PEM_PATTERN =
  /^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=\n]+\n-----END PUBLIC KEY-----$/;

const POSTGRES_PROTOCOLS = ['postgres:', 'postgresql:'];
const AMQP_PROTOCOLS = ['amqp:', 'amqps:'];

/**
 * Validates the shape of a PostgreSQL connection URL without ever echoing it:
 * the URL contains credentials, so failures must use a fixed message and never
 * include the value (Joi's `any.invalid` message doesn't).
 */
const postgresUrl = (value: string, helpers: Joi.CustomHelpers) => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return helpers.error('any.invalid');
  }

  const hasDatabase = url.pathname.length > 1;
  if (
    !POSTGRES_PROTOCOLS.includes(url.protocol) ||
    !url.hostname ||
    !hasDatabase
  ) {
    return helpers.error('any.invalid');
  }
  return value;
};

/**
 * Validates the shape of an AMQP connection URL (`amqp://` or `amqps://` with
 * a host) without ever echoing it: like the database URL it normally contains
 * credentials, so failures use a fixed message and never include the value.
 */
const amqpUrl = (value: string, helpers: Joi.CustomHelpers) => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return helpers.error('any.invalid');
  }

  if (!AMQP_PROTOCOLS.includes(url.protocol) || !url.hostname) {
    return helpers.error('any.invalid');
  }
  return value;
};

/**
 * The retry delay grows from the base up to the maximum, so a maximum below
 * the base makes no sense. Both values are already converted to numbers here:
 * Joi validates the base first because this key refers to it.
 */
const retryMaxNotBelowBase = (value: number, helpers: Joi.CustomHelpers) => {
  const base = (helpers.state.ancestors[0] as Record<string, unknown>)
    .OUTBOX_RETRY_BASE_DELAY_MS;
  if (typeof base === 'number' && value < base) {
    return helpers.error('outbox.retryMaxBelowBase');
  }
  return value;
};

/**
 * A publish confirmation must time out before the event's lease expires, or
 * another relay instance could claim and publish an event that is still being
 * published. Like `retryMaxNotBelowBase` this reads an already converted
 * sibling value, so `OUTBOX_LEASE_MS` must be declared before this key. If the
 * lease itself is invalid, its own error is reported and this check is skipped.
 */
const publishTimeoutBelowLease = (
  value: number,
  helpers: Joi.CustomHelpers,
) => {
  const lease = (helpers.state.ancestors[0] as Record<string, unknown>)
    .OUTBOX_LEASE_MS;
  if (typeof lease === 'number' && value >= lease) {
    return helpers.error('outbox.publishTimeoutNotBelowLease');
  }
  return value;
};

export const DEFAULT_OUTBOX_PUBLISH_TIMEOUT_MS = 5000;

const defaultPublishTimeout = (parent: Record<string, unknown>): number => {
  const lease = parent.OUTBOX_LEASE_MS;
  return typeof lease === 'number' && lease <= DEFAULT_OUTBOX_PUBLISH_TIMEOUT_MS
    ? lease - 1
    : DEFAULT_OUTBOX_PUBLISH_TIMEOUT_MS;
};

export const DEFAULT_OUTBOX_RECONNECT_MAX_DELAY_MS = 30_000;

// Joi does not validate defaults either, and a base above 30000 is allowed, so
// an unset maximum is raised to the base rather than ending up below it.
const defaultReconnectMax = (parent: Record<string, unknown>): number => {
  const base = parent.OUTBOX_RECONNECT_BASE_DELAY_MS;
  return typeof base === 'number'
    ? Math.max(DEFAULT_OUTBOX_RECONNECT_MAX_DELAY_MS, base)
    : DEFAULT_OUTBOX_RECONNECT_MAX_DELAY_MS;
};

/** Same idea as `retryMaxNotBelowBase`, for the broker reconnect backoff. */
const reconnectMaxNotBelowBase = (
  value: number,
  helpers: Joi.CustomHelpers,
) => {
  const base = (helpers.state.ancestors[0] as Record<string, unknown>)
    .OUTBOX_RECONNECT_BASE_DELAY_MS;
  if (typeof base === 'number' && value < base) {
    return helpers.error('outbox.reconnectMaxBelowBase');
  }
  return value;
};

/** Same idea for the profile provisioning consumer reconnect backoff. */
const provisioningReconnectMaxNotBelowBase = (
  value: number,
  helpers: Joi.CustomHelpers,
) => {
  const base = (helpers.state.ancestors[0] as Record<string, unknown>)
    .PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS;
  if (typeof base === 'number' && value < base) {
    return helpers.error('provisioning.reconnectMaxBelowBase');
  }
  return value;
};

const blockProjectionReconnectMaxNotBelowBase = (
  value: number,
  helpers: Joi.CustomHelpers,
) => {
  const base = (helpers.state.ancestors[0] as Record<string, unknown>)
    .BLOCK_PROJECTION_RECONNECT_BASE_DELAY_MS;
  if (typeof base === 'number' && value < base) {
    return helpers.error('blockProjection.reconnectMaxBelowBase');
  }
  return value;
};

/**
 * Normalizes a PEM key loaded from an environment variable, converting escaped
 * `\n` / `\r\n` sequences to real line breaks.
 */
export function normalizePemKey(value: string): string {
  return value
    .trim()
    .replace(/\\r\\n|\\n/g, '\n')
    .replace(/\r\n/g, '\n');
}

/**
 * Validates an ES256 (EC P-256 / prime256v1) public key in SPKI PEM format
 * without ever echoing key material. A private key is rejected outright (Node
 * would otherwise derive its public key), so this service can never be
 * configured with signing material.
 */
const ecP256PublicKey = (value: string, helpers: Joi.CustomHelpers) => {
  const normalized = normalizePemKey(value);
  if (!PUBLIC_KEY_PEM_PATTERN.test(normalized)) {
    return helpers.error('jwt.invalidKey');
  }

  try {
    const key = createPublicKey({ key: normalized, format: 'pem' });
    if (
      key.type !== 'public' ||
      key.asymmetricKeyType !== 'ec' ||
      key.asymmetricKeyDetails?.namedCurve !== REQUIRED_EC_CURVE
    ) {
      return helpers.error('jwt.invalidKey');
    }
  } catch {
    return helpers.error('jwt.invalidKey');
  }

  return normalized;
};

export const envValidationSchema = Joi.object<EnvironmentVariables, true>({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),

  // `.port()` allows 0 (a random port); a service needs a predictable one.
  PORT: Joi.number().port().min(1).default(3002),

  USER_DATABASE_URL: Joi.string().custom(postgresUrl).required().messages({
    'any.invalid':
      '{{#label}} must be a postgresql:// connection URL with a host and a database name',
  }),

  // The public key is never echoed: the message uses only the label.
  JWT_ACCESS_PUBLIC_KEY: Joi.string()
    .custom(ecP256PublicKey)
    .required()
    .messages({
      'jwt.invalidKey':
        '{{#label}} must be a valid EC P-256 (prime256v1) public key in PEM format',
    }),
  JWT_ISSUER: Joi.string().trim().min(1).max(255).default(DEFAULT_JWT_ISSUER),
  JWT_AUDIENCE: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_JWT_AUDIENCE),

  // Opt-in: the publisher runs only when this is set to `true`. It defaults to
  // off because the publisher declares an exchange but no queues: with no
  // consumer queue bound, RabbitMQ confirms a message and then discards it,
  // while the outbox row is marked PUBLISHED. A service that merely has a
  // RABBITMQ_URL in a shared .env must therefore not start relaying events on
  // its own, and an environment with no broker configured must still boot.
  // Joi converts 'true' / 'false' strings.
  OUTBOX_PUBLISHER_ENABLED: Joi.boolean().default(false),

  PROFILE_PROVISIONING_CONSUMER_ENABLED: Joi.boolean().default(false),
  PROFILE_PROVISIONING_QUEUE: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_PROFILE_PROVISIONING_QUEUE),
  PROFILE_PROVISIONING_DLQ: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_PROFILE_PROVISIONING_DLQ),
  PROFILE_PROVISIONING_PREFETCH: Joi.number()
    .integer()
    .min(1)
    .max(100)
    .default(DEFAULT_PROFILE_PROVISIONING_PREFETCH),
  PROFILE_PROVISIONING_MAX_RETRIES: Joi.number()
    .integer()
    .min(0)
    .max(100)
    .default(DEFAULT_PROFILE_PROVISIONING_MAX_RETRIES),
  PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(DEFAULT_PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS),
  PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS: Joi.number()
    .integer()
    .min(1000)
    .max(300_000)
    .default(DEFAULT_PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS)
    .custom(provisioningReconnectMaxNotBelowBase)
    .messages({
      'provisioning.reconnectMaxBelowBase':
        '{{#label}} must be greater than or equal to PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS',
    }),
  PROFILE_PROVISIONING_SHUTDOWN_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1000)
    .max(60_000)
    .default(DEFAULT_PROFILE_PROVISIONING_SHUTDOWN_TIMEOUT_MS),

  BLOCK_PROJECTION_CONSUMER_ENABLED: Joi.boolean().default(false),
  BLOCK_PROJECTION_QUEUE: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_BLOCK_PROJECTION_QUEUE),
  BLOCK_PROJECTION_DLQ: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_BLOCK_PROJECTION_DLQ),
  BLOCK_PROJECTION_PREFETCH: Joi.number()
    .integer()
    .min(1)
    .max(100)
    .default(DEFAULT_BLOCK_PROJECTION_PREFETCH),
  BLOCK_PROJECTION_MAX_RETRIES: Joi.number()
    .integer()
    .min(0)
    .max(100)
    .default(DEFAULT_BLOCK_PROJECTION_MAX_RETRIES),
  BLOCK_PROJECTION_RECONNECT_BASE_DELAY_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(DEFAULT_BLOCK_PROJECTION_RECONNECT_BASE_DELAY_MS),
  BLOCK_PROJECTION_RECONNECT_MAX_DELAY_MS: Joi.number()
    .integer()
    .min(1000)
    .max(300_000)
    .default(DEFAULT_BLOCK_PROJECTION_RECONNECT_MAX_DELAY_MS)
    .custom(blockProjectionReconnectMaxNotBelowBase)
    .messages({
      'blockProjection.reconnectMaxBelowBase':
        '{{#label}} must be greater than or equal to BLOCK_PROJECTION_RECONNECT_BASE_DELAY_MS',
    }),
  BLOCK_PROJECTION_SHUTDOWN_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1000)
    .max(60_000)
    .default(DEFAULT_BLOCK_PROJECTION_SHUTDOWN_TIMEOUT_MS),

  // Required when the outbox publisher, provisioning consumer, or block
  // projection consumer is enabled.
  RABBITMQ_URL: Joi.string()
    .custom(amqpUrl)
    .when('OUTBOX_PUBLISHER_ENABLED', {
      is: true,
      // oxlint-disable-next-line unicorn/no-thenable
      then: Joi.required(),
      otherwise: Joi.when('PROFILE_PROVISIONING_CONSUMER_ENABLED', {
        is: true,
        // oxlint-disable-next-line unicorn/no-thenable
        then: Joi.required(),
        otherwise: Joi.when('BLOCK_PROJECTION_CONSUMER_ENABLED', {
          is: true,
          // oxlint-disable-next-line unicorn/no-thenable
          then: Joi.required(),
          otherwise: Joi.optional().allow(''),
        }),
      }),
    })
    .messages({
      'any.invalid':
        '{{#label}} must be an amqp:// or amqps:// connection URL with a host',
    }),
  RABBITMQ_EXCHANGE: Joi.string()
    .trim()
    .min(1)
    .max(128)
    .default(DEFAULT_RABBITMQ_EXCHANGE),
  OUTBOX_POLL_INTERVAL_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(1000),
  OUTBOX_BATCH_SIZE: Joi.number().integer().min(1).max(500).default(50),
  OUTBOX_LEASE_MS: Joi.number()
    .integer()
    .min(5000)
    .max(600_000)
    .default(30_000),
  OUTBOX_MAX_RETRIES: Joi.number().integer().min(1).max(100).default(10),
  OUTBOX_RETRY_BASE_DELAY_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(1000),
  OUTBOX_RETRY_MAX_DELAY_MS: Joi.number()
    .integer()
    .min(1000)
    .max(3_600_000)
    .default(60_000)
    // Not a second `.min()`, which would replace the range check above.
    .custom(retryMaxNotBelowBase)
    .messages({
      'outbox.retryMaxBelowBase':
        '{{#label}} must be greater than or equal to OUTBOX_RETRY_BASE_DELAY_MS',
    }),

  // Broker connection and publishing behaviour of the outbox publisher. All are
  // optional and have safe defaults, so existing .env files need no change.
  OUTBOX_CONNECT_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1000)
    .max(60_000)
    .default(5000),
  // Declared after OUTBOX_LEASE_MS (see `publishTimeoutBelowLease`). Joi does
  // not validate defaults, so the default is derived here: 5000, except that it
  // is kept below a (minimum-sized) lease instead of silently violating the rule.
  OUTBOX_PUBLISH_TIMEOUT_MS: Joi.number()
    .integer()
    .min(500)
    .max(60_000)
    .default(defaultPublishTimeout)
    .custom(publishTimeoutBelowLease)
    .messages({
      'outbox.publishTimeoutNotBelowLease':
        '{{#label}} must be less than OUTBOX_LEASE_MS',
    }),
  OUTBOX_RECONNECT_BASE_DELAY_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(1000),
  OUTBOX_RECONNECT_MAX_DELAY_MS: Joi.number()
    .integer()
    .min(1000)
    .max(300_000)
    .default(defaultReconnectMax)
    .custom(reconnectMaxNotBelowBase)
    .messages({
      'outbox.reconnectMaxBelowBase':
        '{{#label}} must be greater than or equal to OUTBOX_RECONNECT_BASE_DELAY_MS',
    }),
  OUTBOX_SHUTDOWN_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1000)
    .max(60_000)
    .default(10_000),
  RABBITMQ_HEARTBEAT_SEC: Joi.number().integer().min(5).max(300).default(30),
});
