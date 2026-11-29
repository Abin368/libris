import { createPrivateKey } from 'node:crypto';

import Joi from 'joi';

/**
 * Validated environment for the Auth Service. `ConfigService` is typed with
 * this interface so `config.get('PORT', { infer: true })` is a `number`.
 */
export interface EnvironmentVariables {
  // Shared (root .env)
  NODE_ENV: 'development' | 'test' | 'production';
  POSTGRES_HOST: string;
  POSTGRES_PORT: number;
  AUTH_DATABASE_URL: string;

  // Service-specific (apps/auth-service/.env)
  PORT: number;
  JWT_ACCESS_PRIVATE_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  JWT_ACCESS_TTL_SECONDS: number;
  REFRESH_TOKEN_TTL_SECONDS: number;
  REFRESH_COOKIE_PATH: string;
}

export const DEFAULT_JWT_ISSUER = 'libris-auth';
export const DEFAULT_JWT_AUDIENCE = 'libris-api';

const PLACEHOLDER_KEY_PATTERN = /change-me|example|dev-only/i;
const REQUIRED_EC_CURVE = 'prime256v1';

const POSTGRES_PROTOCOLS = ['postgres:', 'postgresql:'];

/**
 * Normalizes a PEM key loaded from an environment variable, converting escaped
 * `\n` / `\r\n` sequences to real line breaks.
 */
export function normalizePemKey(value: string): string {
  return value.trim().replace(/\\r\\n|\\n/g, '\n');
}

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
 * Validates an ES256 (EC P-256 / prime256v1) private key in PEM format without
 * ever echoing key material in error messages.
 */
const ecP256PrivateKey = (value: string, helpers: Joi.CustomHelpers) => {
  if (PLACEHOLDER_KEY_PATTERN.test(value)) {
    return helpers.error('jwt.placeholder');
  }

  const normalized = normalizePemKey(value);
  if (
    !normalized.includes('-----BEGIN ') ||
    !normalized.includes('-----END ')
  ) {
    return helpers.error('jwt.invalidKey');
  }

  try {
    const key = createPrivateKey({ key: normalized, format: 'pem' });
    if (
      key.type !== 'private' ||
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
  POSTGRES_HOST: Joi.string().required(),
  POSTGRES_PORT: Joi.number().port().required(),
  AUTH_DATABASE_URL: Joi.string().custom(postgresUrl).required().messages({
    'any.invalid':
      '{{#label}} must be a postgresql:// connection URL with a host and a database name',
  }),

  PORT: Joi.number().port().default(3001),

  // The private key is never echoed: every message below uses only the label.
  JWT_ACCESS_PRIVATE_KEY: Joi.string()
    .custom(ecP256PrivateKey)
    .required()
    .messages({
      'jwt.placeholder': '{{#label}} must not be a placeholder or dev value',
      'jwt.invalidKey':
        '{{#label}} must be a valid EC P-256 (prime256v1) private key in PEM format',
    }),
  JWT_ISSUER: Joi.string().trim().min(1).max(255).default(DEFAULT_JWT_ISSUER),
  JWT_AUDIENCE: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_JWT_AUDIENCE),
  // Short-lived access token: 15 minutes by default, at most 1 hour.
  JWT_ACCESS_TTL_SECONDS: Joi.number().integer().min(1).max(3600).default(900),
  // Refresh session lifetime: 7 days by default, at most 90 days.
  REFRESH_TOKEN_TTL_SECONDS: Joi.number()
    .integer()
    .min(60)
    .max(90 * 24 * 60 * 60)
    .default(7 * 24 * 60 * 60),
  // Path the refresh cookie is restricted to. Must cover /auth/refresh and
  // /auth/logout as the browser sees them (adjust when behind a path prefix).
  REFRESH_COOKIE_PATH: Joi.string()
    .pattern(/^\/\S*$/)
    .default('/auth'),
});
