import { createPublicKey } from 'node:crypto';

import Joi from 'joi';

export interface EnvironmentVariables {
  NODE_ENV: 'development' | 'test' | 'production';

  PORT: number;
  NOTIFICATION_DATABASE_URL: string;
  JWT_ACCESS_PUBLIC_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;

  RABBITMQ_URL: string;
  RABBITMQ_EXCHANGE: string;
  RABBITMQ_HEARTBEAT: number;
  NOTIFICATION_CONSUMER_ENABLED: boolean;
  NOTIFICATION_CONSUMER_QUEUE: string;
  NOTIFICATION_CONSUMER_DLQ: string;
  NOTIFICATION_CONSUMER_PREFETCH: number;
  NOTIFICATION_CONSUMER_MAX_RETRIES: number;
}

export const DEFAULT_JWT_ISSUER = 'libris-auth';
export const DEFAULT_JWT_AUDIENCE = 'libris-api';
export const DEFAULT_RABBITMQ_EXCHANGE = 'libris.events';
export const DEFAULT_NOTIFICATION_CONSUMER_QUEUE =
  'notification-service.notifications';
export const DEFAULT_NOTIFICATION_CONSUMER_DLQ =
  'notification-service.notifications.dlq';
export const DEFAULT_RABBITMQ_HEARTBEAT = 60;
export const DEFAULT_NOTIFICATION_CONSUMER_PREFETCH = 10;
export const DEFAULT_NOTIFICATION_CONSUMER_MAX_RETRIES = 5;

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
});
