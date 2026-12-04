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
}

export const DEFAULT_JWT_ISSUER = 'libris-auth';
export const DEFAULT_JWT_AUDIENCE = 'libris-api';
export const DEFAULT_GOOGLE_BOOKS_TIMEOUT_MS = 5000;
export const DEFAULT_DISCOVERY_CACHE_TTL_SECONDS = 300;

const REQUIRED_EC_CURVE = 'prime256v1';
const PUBLIC_KEY_PEM_PATTERN =
  /^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=\n]+\n-----END PUBLIC KEY-----$/;

const POSTGRES_PROTOCOLS = ['postgres:', 'postgresql:'];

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
});
