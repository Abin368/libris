import { createPublicKey } from 'node:crypto';

import Joi from 'joi';

export interface EnvironmentVariables {
  NODE_ENV: 'development' | 'test' | 'production';

  PORT: number;
  SOCIAL_DATABASE_URL: string;
  JWT_ACCESS_PUBLIC_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;

  USER_SERVICE_URL: string;
  USER_SERVICE_TIMEOUT_MS: number;

  BOOK_CATALOG_SERVICE_URL: string;
  BOOK_CATALOG_TIMEOUT_MS: number;

  RABBITMQ_URL?: string;
  RABBITMQ_EXCHANGE: string;
  RABBITMQ_HEARTBEAT: number;
  RABBITMQ_HEARTBEAT_SEC: number;
  ACTIVITY_CONSUMER_ENABLED: boolean;
  ACTIVITY_CONSUMER_QUEUE: string;
  ACTIVITY_CONSUMER_DLQ: string;

  OUTBOX_PUBLISHER_ENABLED: boolean;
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

  SOCIAL_ENGAGEMENT_ENABLED: boolean;
  SOCIAL_COMMENT_RATE_LIMIT: number;
  SOCIAL_COMMENT_RATE_WINDOW_MS: number;
}

export const DEFAULT_JWT_ISSUER = 'libris-auth';
export const DEFAULT_JWT_AUDIENCE = 'libris-api';
export const DEFAULT_USER_SERVICE_TIMEOUT_MS = 5000;
export const DEFAULT_BOOK_CATALOG_TIMEOUT_MS = 5000;
export const DEFAULT_RABBITMQ_EXCHANGE = 'libris.events';
export const DEFAULT_ACTIVITY_CONSUMER_QUEUE = 'social-service.activities';
export const DEFAULT_ACTIVITY_CONSUMER_DLQ = 'social-service.activities.dlq';
export const DEFAULT_RABBITMQ_HEARTBEAT = 60;
export const DEFAULT_OUTBOX_PUBLISH_TIMEOUT_MS = 5000;
export const DEFAULT_OUTBOX_RECONNECT_MAX_DELAY_MS = 30_000;

const REQUIRED_EC_CURVE = 'prime256v1';
const PUBLIC_KEY_PEM_PATTERN =
  /^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=\n]+\n-----END PUBLIC KEY-----$/;

const POSTGRES_PROTOCOLS = ['postgres:', 'postgresql:'];
const AMQP_PROTOCOLS = ['amqp:', 'amqps:'];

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

export function normalizePemKey(value: string): string {
  return value
    .trim()
    .replace(/\\r\\n|\\n/g, '\n')
    .replace(/\r\n/g, '\n');
}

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

const amqpUrl = (value: string, helpers: Joi.CustomHelpers) => {
  if (value === undefined || value === '') {
    return value;
  }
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

const defaultPublishTimeout = (parent: Record<string, unknown>): number => {
  const lease = parent.OUTBOX_LEASE_MS;
  return typeof lease === 'number' && lease <= DEFAULT_OUTBOX_PUBLISH_TIMEOUT_MS
    ? lease - 1
    : DEFAULT_OUTBOX_PUBLISH_TIMEOUT_MS;
};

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

export const envValidationSchema = Joi.object<EnvironmentVariables, true>({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),

  PORT: Joi.number().port().min(1).default(3007),

  SOCIAL_DATABASE_URL: Joi.string().custom(postgresUrl).required().messages({
    'any.invalid':
      '{{#label}} must be a postgresql:// connection URL with a host and a database name',
  }),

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

  USER_SERVICE_URL: Joi.string().uri({ scheme: ['http', 'https'] }).required(),
  USER_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(DEFAULT_USER_SERVICE_TIMEOUT_MS),

  BOOK_CATALOG_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  BOOK_CATALOG_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(DEFAULT_BOOK_CATALOG_TIMEOUT_MS),

  ACTIVITY_CONSUMER_ENABLED: Joi.boolean().default(false),
  OUTBOX_PUBLISHER_ENABLED: Joi.boolean().default(false),

  RABBITMQ_URL: Joi.string()
    .allow('')
    .optional()
    .custom((value: string | undefined, helpers) => {
      const parent = helpers.state.ancestors[0] as Record<string, unknown>;
      const required =
        parent.ACTIVITY_CONSUMER_ENABLED === true ||
        parent.OUTBOX_PUBLISHER_ENABLED === true;
      if (required && (value === undefined || value === '')) {
        return helpers.error('any.required');
      }
      if (value === undefined || value === '') {
        return value;
      }
      return amqpUrl(value, helpers);
    })
    .messages({
      'any.invalid':
        '{{#label}} must be an amqp:// or amqps:// connection URL with a host',
    }),

  RABBITMQ_EXCHANGE: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_RABBITMQ_EXCHANGE),
  RABBITMQ_HEARTBEAT: Joi.number()
    .integer()
    .min(0)
    .max(600)
    .default(DEFAULT_RABBITMQ_HEARTBEAT),
  RABBITMQ_HEARTBEAT_SEC: Joi.number().integer().min(5).max(300).default(30),
  ACTIVITY_CONSUMER_QUEUE: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_ACTIVITY_CONSUMER_QUEUE),
  ACTIVITY_CONSUMER_DLQ: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_ACTIVITY_CONSUMER_DLQ),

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

  // Likes and comments need the add_activity_engagement migration; keep this
  // false until it has been applied.
  SOCIAL_ENGAGEMENT_ENABLED: Joi.boolean().default(false),
  // Per-user cap on new activity comments (independent of gateway IP limits).
  SOCIAL_COMMENT_RATE_LIMIT: Joi.number().integer().min(1).max(1000).default(20),
  SOCIAL_COMMENT_RATE_WINDOW_MS: Joi.number()
    .integer()
    .min(1000)
    .max(86_400_000)
    .default(600_000),
});
