import { createPublicKey } from 'node:crypto';

import Joi from 'joi';

export interface EnvironmentVariables {
  NODE_ENV: 'development' | 'test' | 'production';

  PORT: number;
  RECOMMENDATION_DATABASE_URL: string;
  JWT_ACCESS_PUBLIC_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;

  USER_SERVICE_URL: string;
  USER_SERVICE_TIMEOUT_MS: number;

  READING_SERVICE_URL: string;
  READING_SERVICE_TIMEOUT_MS: number;

  REVIEW_SERVICE_URL: string;
  REVIEW_SERVICE_TIMEOUT_MS: number;

  BOOK_CATALOG_SERVICE_URL: string;
  BOOK_CATALOG_TIMEOUT_MS: number;

  RECOMMENDATION_CACHE_TTL_MS: number;
  RECOMMENDATION_DEFAULT_LIMIT: number;
  RECOMMENDATION_MAX_LIMIT: number;
}

export const DEFAULT_JWT_ISSUER = 'libris-auth';
export const DEFAULT_JWT_AUDIENCE = 'libris-api';
export const DEFAULT_USER_SERVICE_TIMEOUT_MS = 5000;
export const DEFAULT_READING_SERVICE_TIMEOUT_MS = 5000;
export const DEFAULT_REVIEW_SERVICE_TIMEOUT_MS = 5000;
export const DEFAULT_BOOK_CATALOG_TIMEOUT_MS = 5000;
export const DEFAULT_RECOMMENDATION_CACHE_TTL_MS = 300_000;
export const DEFAULT_RECOMMENDATION_DEFAULT_LIMIT = 12;
export const DEFAULT_RECOMMENDATION_MAX_LIMIT = 50;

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

export const envValidationSchema = Joi.object<EnvironmentVariables, true>({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),

  PORT: Joi.number().port().min(1).default(3008),

  RECOMMENDATION_DATABASE_URL: Joi.string().custom(postgresUrl).required().messages({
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

  READING_SERVICE_URL: Joi.string().uri({ scheme: ['http', 'https'] }).required(),
  READING_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(DEFAULT_READING_SERVICE_TIMEOUT_MS),

  REVIEW_SERVICE_URL: Joi.string().uri({ scheme: ['http', 'https'] }).required(),
  REVIEW_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(DEFAULT_REVIEW_SERVICE_TIMEOUT_MS),

  BOOK_CATALOG_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  BOOK_CATALOG_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(DEFAULT_BOOK_CATALOG_TIMEOUT_MS),

  RECOMMENDATION_CACHE_TTL_MS: Joi.number()
    .integer()
    .min(1_000)
    .max(86_400_000)
    .default(DEFAULT_RECOMMENDATION_CACHE_TTL_MS),

  RECOMMENDATION_DEFAULT_LIMIT: Joi.number()
    .integer()
    .min(1)
    .max(100)
    .default(DEFAULT_RECOMMENDATION_DEFAULT_LIMIT),

  RECOMMENDATION_MAX_LIMIT: Joi.number()
    .integer()
    .min(1)
    .max(200)
    .default(DEFAULT_RECOMMENDATION_MAX_LIMIT),
});