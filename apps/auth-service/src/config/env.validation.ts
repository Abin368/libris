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

  // Password-reset OTP
  OTP_HASH_PEPPER: string;
  PASSWORD_RESET_OTP_TTL_SECONDS: number;
  PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: number;
  PASSWORD_RESET_MAX_ATTEMPTS: number;
  PASSWORD_RESET_TOKEN_TTL_SECONDS: number;
  PASSWORD_RESET_MAX_REQUESTS_PER_EMAIL: number;
  PASSWORD_RESET_MAX_REQUESTS_PER_IP: number;
  PASSWORD_RESET_REQUEST_WINDOW_SECONDS: number;

  // Transactional email
  EMAIL_PROVIDER: 'console' | 'resend';
  EMAIL_FROM: string;
  RESEND_API_KEY: string;

  // Google OAuth
  GOOGLE_OAUTH_CLIENT_ID: string;
  GOOGLE_OAUTH_CLIENT_SECRET: string;
  GOOGLE_OAUTH_CALLBACK_URL: string;
  OAUTH_FRONTEND_BASE_URL: string;
  OAUTH_ALLOWED_RETURN_ORIGINS: string;
  OAUTH_STATE_TTL_SECONDS: number;
  OAUTH_LINK_CHALLENGE_TTL_SECONDS: number;
  OAUTH_START_MAX_REQUESTS_PER_IP: number;
  OAUTH_START_REQUEST_WINDOW_SECONDS: number;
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
      return value;
    } catch {
      return helpers.error('any.invalid');
    }
  });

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

  OTP_HASH_PEPPER: Joi.string().min(32).max(256).required().messages({
    'string.min': '{{#label}} must be at least 32 characters',
  }),
  PASSWORD_RESET_OTP_TTL_SECONDS: Joi.number()
    .integer()
    .min(60)
    .max(3600)
    .default(300),
  PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: Joi.number()
    .integer()
    .min(10)
    .max(3600)
    .default(60),
  PASSWORD_RESET_MAX_ATTEMPTS: Joi.number().integer().min(1).max(20).default(5),
  PASSWORD_RESET_TOKEN_TTL_SECONDS: Joi.number()
    .integer()
    .min(60)
    .max(3600)
    .default(600),
  PASSWORD_RESET_MAX_REQUESTS_PER_EMAIL: Joi.number()
    .integer()
    .min(1)
    .max(100)
    .default(5),
  PASSWORD_RESET_MAX_REQUESTS_PER_IP: Joi.number()
    .integer()
    .min(1)
    .max(1000)
    .default(20),
  PASSWORD_RESET_REQUEST_WINDOW_SECONDS: Joi.number()
    .integer()
    .min(60)
    .max(86_400)
    .default(3600),

  EMAIL_PROVIDER: Joi.string().valid('console', 'resend').default('console'),
  EMAIL_FROM: Joi.string().trim().allow('').default('Libris <onboarding@resend.dev>'),
  RESEND_API_KEY: Joi.string().allow('').default(''),

  GOOGLE_OAUTH_CLIENT_ID: Joi.string().allow('').default(''),
  GOOGLE_OAUTH_CLIENT_SECRET: Joi.string().allow('').default(''),
  GOOGLE_OAUTH_CALLBACK_URL: optionalAbsoluteHttpUrl,
  OAUTH_FRONTEND_BASE_URL: optionalAbsoluteHttpUrl,
  OAUTH_ALLOWED_RETURN_ORIGINS: Joi.string().allow('').default(''),
  OAUTH_STATE_TTL_SECONDS: Joi.number().integer().min(60).max(3600).default(600),
  OAUTH_LINK_CHALLENGE_TTL_SECONDS: Joi.number()
    .integer()
    .min(60)
    .max(3600)
    .default(600),
  // Defence-in-depth when auth-service is hit directly (gateway is primary).
  OAUTH_START_MAX_REQUESTS_PER_IP: Joi.number()
    .integer()
    .min(1)
    .max(1000)
    .default(10),
  OAUTH_START_REQUEST_WINDOW_SECONDS: Joi.number()
    .integer()
    .min(60)
    .max(86_400)
    .default(900),
})
  .custom((value: EnvironmentVariables, helpers) => {
    if (value.EMAIL_PROVIDER === 'resend') {
      if (!value.RESEND_API_KEY || PLACEHOLDER_KEY_PATTERN.test(value.RESEND_API_KEY)) {
        return helpers.error('email.resendKey');
      }
      if (!value.EMAIL_FROM.includes('@')) {
        return helpers.error('email.from');
      }
    }
    return value;
  })
  .messages({
    'email.resendKey':
      'RESEND_API_KEY is required when EMAIL_PROVIDER=resend',
    'email.from': 'EMAIL_FROM must be a valid sender when EMAIL_PROVIDER=resend',
  });
