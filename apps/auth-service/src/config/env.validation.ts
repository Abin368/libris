import { createPrivateKey, timingSafeEqual, type KeyObject } from 'node:crypto';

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

  // Service-to-service JWTs (separate ES256 key pair from user access tokens)
  JWT_SERVICE_PRIVATE_KEY: string;
  JWT_SERVICE_AUDIENCE: string;
  JWT_SERVICE_TTL_SECONDS: number;
  S2S_NOTIFICATION_CLIENT_ID: string;
  S2S_NOTIFICATION_CLIENT_SECRET_HASH: string;
  S2S_TOKEN_MAX_REQUESTS_PER_IP: number;
  S2S_TOKEN_REQUEST_WINDOW_SECONDS: number;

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
export const DEFAULT_JWT_SERVICE_AUDIENCE = 'libris-internal';
export const DEFAULT_JWT_SERVICE_TTL_SECONDS = 300;
export const DEFAULT_RABBITMQ_EXCHANGE = 'libris.events';

const PLACEHOLDER_KEY_PATTERN = /change-me|example|dev-only/i;
const REQUIRED_EC_CURVE = 'prime256v1';
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/i;

const POSTGRES_PROTOCOLS = ['postgres:', 'postgresql:'];
const AMQP_PROTOCOLS = ['amqp:', 'amqps:'];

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

/**
 * Normalizes a PEM key loaded from an environment variable, converting escaped
 * `\n` / `\r\n` sequences to real line breaks and collapsing harmless PEM
 * whitespace so formatting-only differences do not change key identity.
 */
export function normalizePemKey(value: string): string {
  return value
    .trim()
    .replace(/\\r\\n|\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/\n{2,}/g, '\n');
}

/**
 * Returns true when two private keys are cryptographically identical.
 * Compares canonical PKCS#8 DER exports so PEM whitespace cannot bypass the check.
 * Never logs or returns key material.
 */
export function privateKeysAreIdentical(
  leftPem: string,
  rightPem: string,
): boolean {
  let left: KeyObject;
  let right: KeyObject;
  try {
    left = createPrivateKey({
      key: normalizePemKey(leftPem),
      format: 'pem',
    });
    right = createPrivateKey({
      key: normalizePemKey(rightPem),
      format: 'pem',
    });
  } catch {
    return false;
  }

  const leftDer = left.export({ type: 'pkcs8', format: 'der' });
  const rightDer = right.export({ type: 'pkcs8', format: 'der' });
  if (leftDer.length !== rightDer.length) {
    return false;
  }
  return timingSafeEqual(leftDer, rightDer);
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

  // Separate ES256 key for service tokens. Empty disables S2S in local/test;
  // production requires a real key (never reuse JWT_ACCESS_PRIVATE_KEY).
  JWT_SERVICE_PRIVATE_KEY: Joi.string().allow('').default(''),
  JWT_SERVICE_AUDIENCE: Joi.string()
    .trim()
    .min(1)
    .max(255)
    .default(DEFAULT_JWT_SERVICE_AUDIENCE),
  JWT_SERVICE_TTL_SECONDS: Joi.number()
    .integer()
    .min(30)
    .max(900)
    .default(DEFAULT_JWT_SERVICE_TTL_SECONDS),
  S2S_NOTIFICATION_CLIENT_ID: Joi.string().trim().allow('').default(''),
  // SHA-256 hex digest of the high-entropy client secret (never the secret).
  S2S_NOTIFICATION_CLIENT_SECRET_HASH: Joi.string().allow('').default(''),
  S2S_TOKEN_MAX_REQUESTS_PER_IP: Joi.number()
    .integer()
    .min(1)
    .max(1000)
    .default(30),
  S2S_TOKEN_REQUEST_WINDOW_SECONDS: Joi.number()
    .integer()
    .min(60)
    .max(86_400)
    .default(900),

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

    const serviceKey = value.JWT_SERVICE_PRIVATE_KEY.trim();
    if (serviceKey.length > 0) {
      if (PLACEHOLDER_KEY_PATTERN.test(serviceKey)) {
        return helpers.error('s2s.serviceKeyPlaceholder');
      }
      const keyResult = ecP256PrivateKey(serviceKey, helpers);
      if (typeof keyResult !== 'string') {
        return helpers.error('s2s.serviceKeyInvalid');
      }
      value.JWT_SERVICE_PRIVATE_KEY = keyResult;

      // Service and user signing keys must be distinct. Compare canonical DER so
      // PEM whitespace/formatting differences cannot bypass the check. Errors
      // never include key material.
      if (
        privateKeysAreIdentical(
          value.JWT_ACCESS_PRIVATE_KEY,
          value.JWT_SERVICE_PRIVATE_KEY,
        )
      ) {
        return helpers.error('s2s.serviceKeyReused');
      }
    }

    const clientId = value.S2S_NOTIFICATION_CLIENT_ID.trim();
    const secretHash = value.S2S_NOTIFICATION_CLIENT_SECRET_HASH.trim();
    value.S2S_NOTIFICATION_CLIENT_ID = clientId;
    value.S2S_NOTIFICATION_CLIENT_SECRET_HASH = secretHash;

    if (secretHash.length > 0 && !SHA256_HEX_PATTERN.test(secretHash)) {
      return helpers.error('s2s.secretHash');
    }

    if (value.NODE_ENV === 'production') {
      if (serviceKey.length === 0) {
        return helpers.error('s2s.serviceKeyRequired');
      }
      if (clientId.length === 0) {
        return helpers.error('s2s.clientIdRequired');
      }
      if (secretHash.length === 0) {
        return helpers.error('s2s.secretHashRequired');
      }
    }

    // Client identity and secret hash must be configured together.
    if ((clientId.length === 0) !== (secretHash.length === 0)) {
      return helpers.error('s2s.clientPair');
    }

    return value;
  })
  .messages({
    'email.resendKey':
      'RESEND_API_KEY is required when EMAIL_PROVIDER=resend',
    'email.from': 'EMAIL_FROM must be a valid sender when EMAIL_PROVIDER=resend',
    's2s.serviceKeyRequired':
      'JWT_SERVICE_PRIVATE_KEY is required in production',
    's2s.clientIdRequired':
      'S2S_NOTIFICATION_CLIENT_ID is required in production',
    's2s.secretHashRequired':
      'S2S_NOTIFICATION_CLIENT_SECRET_HASH is required in production',
    's2s.secretHash':
      'S2S_NOTIFICATION_CLIENT_SECRET_HASH must be a 64-character SHA-256 hex digest',
    's2s.clientPair':
      'S2S_NOTIFICATION_CLIENT_ID and S2S_NOTIFICATION_CLIENT_SECRET_HASH must both be set or both empty',
    's2s.serviceKeyPlaceholder':
      'JWT_SERVICE_PRIVATE_KEY must not be a placeholder or dev value',
    's2s.serviceKeyInvalid':
      'JWT_SERVICE_PRIVATE_KEY must be a valid EC P-256 (prime256v1) private key in PEM format',
    's2s.serviceKeyReused':
      'JWT_SERVICE_PRIVATE_KEY must be distinct from JWT_ACCESS_PRIVATE_KEY',
  });
