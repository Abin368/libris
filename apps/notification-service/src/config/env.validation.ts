import { createPublicKey } from 'node:crypto';

import Joi from 'joi';

export interface EnvironmentVariables {
  NODE_ENV: 'development' | 'test' | 'production';

  PORT: number;
  NOTIFICATION_DATABASE_URL: string;
  JWT_ACCESS_PUBLIC_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;

  // Service-to-service authentication (Auth Service internal network only).
  // Notification does not verify service JWTs; Auth Service does.
  AUTH_SERVICE_URL: string;
  AUTH_SERVICE_TIMEOUT_MS: number;
  S2S_CLIENT_ID: string;
  S2S_CLIENT_SECRET: string;

  RABBITMQ_URL: string;
  RABBITMQ_EXCHANGE: string;
  RABBITMQ_HEARTBEAT: number;
  NOTIFICATION_CONSUMER_ENABLED: boolean;
  NOTIFICATION_CONSUMER_QUEUE: string;
  NOTIFICATION_CONSUMER_DLQ: string;
  NOTIFICATION_CONSUMER_PREFETCH: number;
  NOTIFICATION_CONSUMER_MAX_RETRIES: number;
  NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS: number;
  NOTIFICATION_CONSUMER_RECONNECT_MAX_DELAY_MS: number;
  NOTIFICATION_CONSUMER_SHUTDOWN_TIMEOUT_MS: number;
}

export const DEFAULT_JWT_ISSUER = 'libris-auth';
export const DEFAULT_JWT_AUDIENCE = 'libris-api';
export const DEFAULT_AUTH_SERVICE_TIMEOUT_MS = 3000;
export const DEFAULT_RABBITMQ_EXCHANGE = 'libris.events';
export const DEFAULT_NOTIFICATION_CONSUMER_QUEUE =
  'notification-service.notifications';
export const DEFAULT_NOTIFICATION_CONSUMER_DLQ =
  'notification-service.notifications.dlq';
export const DEFAULT_RABBITMQ_HEARTBEAT = 60;
export const DEFAULT_NOTIFICATION_CONSUMER_PREFETCH = 10;
export const DEFAULT_NOTIFICATION_CONSUMER_MAX_RETRIES = 5;
export const DEFAULT_NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS = 1_000;
export const DEFAULT_NOTIFICATION_CONSUMER_RECONNECT_MAX_DELAY_MS = 30_000;
export const DEFAULT_NOTIFICATION_CONSUMER_SHUTDOWN_TIMEOUT_MS = 10_000;

const reconnectMaxNotBelowBase = (
  value: number,
  helpers: Joi.CustomHelpers,
) => {
  const base = (
    helpers.state.ancestors[0] as {
      NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS?: number;
    }
  ).NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS;
  if (typeof base === 'number' && value < base) {
    return helpers.error('notification.reconnectMaxBelowBase');
  }
  return value;
};

const REQUIRED_EC_CURVE = 'prime256v1';
const PUBLIC_KEY_PEM_PATTERN =
  /^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=\n]+\n-----END PUBLIC KEY-----$/;

const POSTGRES_PROTOCOLS = ['postgres:', 'postgresql:'];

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
  try {
    const url = new URL(value);
    if (url.protocol !== 'amqp:' && url.protocol !== 'amqps:') {
      return helpers.error('any.invalid');
    }
  } catch {
    return helpers.error('any.invalid');
  }
  return value;
};

const optionalAbsoluteHttpUrl = Joi.string()
  .allow('')
  .default('')
  .custom((value: string, helpers) => {
    if (value === '') {
      return value;
    }
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return helpers.error('any.invalid');
      }
      // Never point S2S traffic at a public API gateway path prefix.
      if (url.pathname.includes('/api/')) {
        return helpers.error('s2s.gatewayUrl');
      }
      return value.replace(/\/$/, '');
    } catch {
      return helpers.error('any.invalid');
    }
  });

export const envValidationSchema = Joi.object<EnvironmentVariables, true>({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),

  PORT: Joi.number().port().min(1).default(3009),

  NOTIFICATION_DATABASE_URL: Joi.string()
    .custom(postgresUrl)
    .required()
    .messages({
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

  AUTH_SERVICE_URL: optionalAbsoluteHttpUrl,
  AUTH_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(30_000)
    .default(DEFAULT_AUTH_SERVICE_TIMEOUT_MS),
  S2S_CLIENT_ID: Joi.string().trim().allow('').default(''),
  S2S_CLIENT_SECRET: Joi.string().allow('').default(''),

  NOTIFICATION_CONSUMER_ENABLED: Joi.boolean().default(false),

  RABBITMQ_URL: Joi.string()
    .custom(amqpUrl)
    .when('NOTIFICATION_CONSUMER_ENABLED', {
      is: true,
      // oxlint-disable-next-line unicorn/no-thenable
      then: Joi.required(),
      otherwise: Joi.optional().allow('').default('amqp://127.0.0.1:1/unused'),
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
  NOTIFICATION_CONSUMER_QUEUE: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_NOTIFICATION_CONSUMER_QUEUE),
  NOTIFICATION_CONSUMER_DLQ: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_NOTIFICATION_CONSUMER_DLQ),
  NOTIFICATION_CONSUMER_PREFETCH: Joi.number()
    .integer()
    .min(1)
    .max(100)
    .default(DEFAULT_NOTIFICATION_CONSUMER_PREFETCH),
  NOTIFICATION_CONSUMER_MAX_RETRIES: Joi.number()
    .integer()
    .min(0)
    .max(50)
    .default(DEFAULT_NOTIFICATION_CONSUMER_MAX_RETRIES),
  NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(DEFAULT_NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS),
  NOTIFICATION_CONSUMER_RECONNECT_MAX_DELAY_MS: Joi.number()
    .integer()
    .min(100)
    .max(600_000)
    .custom(reconnectMaxNotBelowBase)
    .default(DEFAULT_NOTIFICATION_CONSUMER_RECONNECT_MAX_DELAY_MS)
    .messages({
      'notification.reconnectMaxBelowBase':
        '{{#label}} must be greater than or equal to NOTIFICATION_CONSUMER_RECONNECT_BASE_DELAY_MS',
    }),
  NOTIFICATION_CONSUMER_SHUTDOWN_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(300_000)
    .default(DEFAULT_NOTIFICATION_CONSUMER_SHUTDOWN_TIMEOUT_MS),
})
  .custom((value: EnvironmentVariables, helpers) => {
    const authUrl = value.AUTH_SERVICE_URL.trim();
    const clientId = value.S2S_CLIENT_ID.trim();
    const clientSecret = value.S2S_CLIENT_SECRET;

    value.AUTH_SERVICE_URL = authUrl;
    value.S2S_CLIENT_ID = clientId;

    const anyConfigured =
      authUrl.length > 0 || clientId.length > 0 || clientSecret.length > 0;
    const allConfigured =
      authUrl.length > 0 && clientId.length > 0 && clientSecret.length > 0;

    if (anyConfigured && !allConfigured) {
      return helpers.error('s2s.incomplete');
    }

    if (value.NODE_ENV === 'production' && !allConfigured) {
      return helpers.error('s2s.required');
    }

    return value;
  })
  .messages({
    's2s.gatewayUrl':
      'AUTH_SERVICE_URL must point at Auth Service directly, not an /api/ gateway path',
    's2s.incomplete':
      'AUTH_SERVICE_URL, S2S_CLIENT_ID and S2S_CLIENT_SECRET must all be set together',
    's2s.required':
      'S2S Auth Service settings are required in production',
    'jwt.invalidKey':
      '{{#label}} must be a valid EC P-256 (prime256v1) public key in PEM format',
  });
