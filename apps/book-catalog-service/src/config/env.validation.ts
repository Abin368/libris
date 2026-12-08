import { createPublicKey } from 'node:crypto';

import Joi from 'joi';

/**
 * Validated environment for the Book Catalog Service. `ConfigService` is typed
 * with this interface so `config.get('PORT', { infer: true })` is a `number`.
 */
export interface EnvironmentVariables {
  // Shared (root .env)
  NODE_ENV: 'development' | 'test' | 'production';

  // Service-specific
  PORT: number;
  BOOK_DATABASE_URL: string;
  JWT_ACCESS_PUBLIC_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;

  // Google Books (optional key; public volume requests work without it)
  GOOGLE_BOOKS_API_KEY: string;
  GOOGLE_BOOKS_TIMEOUT_MS: number;

  /** In-process discovery response TTL. 0 disables caching. */
  DISCOVERY_CACHE_TTL_SECONDS: number;

  // Transactional outbox publisher (RabbitMQ)
  OUTBOX_PUBLISHER_ENABLED: boolean;
  /** Required when `OUTBOX_PUBLISHER_ENABLED` is true; may be absent otherwise. */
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
export const DEFAULT_GOOGLE_BOOKS_TIMEOUT_MS = 5000;
export const DEFAULT_DISCOVERY_CACHE_TTL_SECONDS = 300;
export const DEFAULT_RABBITMQ_EXCHANGE = 'libris.events';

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

const retryMaxNotBelowBase = (value: number, helpers: Joi.CustomHelpers) => {
  const base = (helpers.state.ancestors[0] as Record<string, unknown>)
    .OUTBOX_RETRY_BASE_DELAY_MS;
  if (typeof base === 'number' && value < base) {
    return helpers.error('outbox.retryMaxBelowBase');
  }
  return value;
};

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

const defaultReconnectMax = (parent: Record<string, unknown>): number => {
  const base = parent.OUTBOX_RECONNECT_BASE_DELAY_MS;
  return typeof base === 'number'
    ? Math.max(DEFAULT_OUTBOX_RECONNECT_MAX_DELAY_MS, base)
    : DEFAULT_OUTBOX_RECONNECT_MAX_DELAY_MS;
};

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
  PORT: Joi.number().port().min(1).default(3003),

  BOOK_DATABASE_URL: Joi.string().custom(postgresUrl).required().messages({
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

  // Optional. Google's public Books API accepts unauthenticated volume requests;
  // a key raises quota. Never log this value.
  GOOGLE_BOOKS_API_KEY: Joi.string().trim().allow('').default(''),
  GOOGLE_BOOKS_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(DEFAULT_GOOGLE_BOOKS_TIMEOUT_MS),

  DISCOVERY_CACHE_TTL_SECONDS: Joi.number()
    .integer()
    .min(0)
    .max(86_400)
    .default(DEFAULT_DISCOVERY_CACHE_TTL_SECONDS),

  OUTBOX_PUBLISHER_ENABLED: Joi.boolean().default(false),

  RABBITMQ_URL: Joi.string()
    .custom(amqpUrl)
    .when('OUTBOX_PUBLISHER_ENABLED', {
      is: true,
      // oxlint-disable-next-line unicorn/no-thenable
      then: Joi.required(),
      otherwise: Joi.optional().allow(''),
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
    .custom(retryMaxNotBelowBase)
    .messages({
      'outbox.retryMaxBelowBase':
        '{{#label}} must be greater than or equal to OUTBOX_RETRY_BASE_DELAY_MS',
    }),
  OUTBOX_CONNECT_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1000)
    .max(60_000)
    .default(5000),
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
