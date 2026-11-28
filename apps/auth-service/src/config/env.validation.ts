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
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_TTL_SECONDS: number;
  REFRESH_TOKEN_TTL_SECONDS: number;
  REFRESH_COOKIE_PATH: string;
}

/** HS256 needs at least 256 bits of key material; 32 characters is the floor. */
export const JWT_SECRET_MIN_LENGTH = 32;
const PLACEHOLDER_SECRET_PATTERN = /change-me/i;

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

/** Rejects the `.env.example` placeholder when running in production. */
const productionSecret = (value: string, helpers: Joi.CustomHelpers) => {
  const nodeEnv = (helpers.state.ancestors[0] as { NODE_ENV?: string })
    .NODE_ENV;
  if (nodeEnv === 'production' && PLACEHOLDER_SECRET_PATTERN.test(value)) {
    return helpers.error('any.invalid');
  }
  return value;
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

  // The secret is never echoed: every message below uses only the label.
  JWT_ACCESS_SECRET: Joi.string()
    .min(JWT_SECRET_MIN_LENGTH)
    .custom(productionSecret)
    .required()
    .messages({
      'string.min': `{{#label}} must be at least ${JWT_SECRET_MIN_LENGTH} characters long`,
      'any.invalid': '{{#label}} must not be a placeholder value in production',
    }),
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
