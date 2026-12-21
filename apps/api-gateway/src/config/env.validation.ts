import Joi from 'joi';

import { parseTrustedProxies } from '../rate-limit/trusted-proxies.js';

/**
 * Validated environment for the API Gateway. `ConfigService` is typed with
 * this interface so `config.get('PORT', { infer: true })` is a `number`.
 */
export interface EnvironmentVariables {
  // Shared (root .env)
  NODE_ENV: 'development' | 'test' | 'production';
  POSTGRES_HOST: string;
  POSTGRES_PORT: number;

  // Service-specific (apps/api-gateway/.env)
  PORT: number;
  AUTH_SERVICE_URL: string;
  AUTH_SERVICE_TIMEOUT_MS: number;
  USER_SERVICE_URL: string;
  USER_SERVICE_TIMEOUT_MS: number;
  BOOK_CATALOG_SERVICE_URL: string;
  BOOK_CATALOG_SERVICE_TIMEOUT_MS: number;
  READING_SERVICE_URL: string;
  READING_SERVICE_TIMEOUT_MS: number;
  REVIEW_SERVICE_URL: string;
  REVIEW_SERVICE_TIMEOUT_MS: number;
  SOCIAL_SERVICE_URL: string;
  SOCIAL_SERVICE_TIMEOUT_MS: number;
  RECOMMENDATION_SERVICE_URL: string;
  RECOMMENDATION_SERVICE_TIMEOUT_MS: number;
  NOTIFICATION_SERVICE_URL: string;
  NOTIFICATION_SERVICE_TIMEOUT_MS: number;

  // Rate limiting of the public auth endpoints (per client IP)
  AUTH_RATE_LIMIT_LOGIN_LIMIT: number;
  AUTH_RATE_LIMIT_LOGIN_WINDOW_MS: number;
  AUTH_RATE_LIMIT_REGISTER_LIMIT: number;
  AUTH_RATE_LIMIT_REGISTER_WINDOW_MS: number;
  AUTH_RATE_LIMIT_REFRESH_LIMIT: number;
  AUTH_RATE_LIMIT_REFRESH_WINDOW_MS: number;
  AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_LIMIT: number;
  AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_WINDOW_MS: number;
  AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_LIMIT: number;
  AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_WINDOW_MS: number;
  AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_LIMIT: number;
  AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_WINDOW_MS: number;
  AUTH_RATE_LIMIT_OAUTH_START_LIMIT: number;
  AUTH_RATE_LIMIT_OAUTH_START_WINDOW_MS: number;
  AUTH_RATE_LIMIT_ADMIN_CREATE_LIMIT: number;
  AUTH_RATE_LIMIT_ADMIN_CREATE_WINDOW_MS: number;
  USER_RATE_LIMIT_PROFILE_LOOKUP_LIMIT: number;
  USER_RATE_LIMIT_PROFILE_LOOKUP_WINDOW_MS: number;
  SOCIAL_RATE_LIMIT_DISCOVERY_LIMIT: number;
  SOCIAL_RATE_LIMIT_DISCOVERY_WINDOW_MS: number;
  SOCIAL_RATE_LIMIT_FRIEND_REQUEST_LIMIT: number;
  SOCIAL_RATE_LIMIT_FRIEND_REQUEST_WINDOW_MS: number;
  SOCIAL_RATE_LIMIT_ENGAGEMENT_LIMIT: number;
  SOCIAL_RATE_LIMIT_ENGAGEMENT_WINDOW_MS: number;
  SOCIAL_RATE_LIMIT_ACTIVITY_READ_LIMIT: number;
  SOCIAL_RATE_LIMIT_ACTIVITY_READ_WINDOW_MS: number;
  AUTH_RATE_LIMIT_STORE_FAILURE_MODE: 'open' | 'closed';
  TRUSTED_PROXIES: string;
}

const rateLimit = (defaultLimit: number) =>
  Joi.number().integer().min(1).max(100_000).default(defaultLimit);

// 1 second to 24 hours.
const rateLimitWindowMs = (defaultMs: number) =>
  Joi.number().integer().min(1000).max(86_400_000).default(defaultMs);

export const envValidationSchema = Joi.object<EnvironmentVariables, true>({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  POSTGRES_HOST: Joi.string().required(),
  POSTGRES_PORT: Joi.number().port().required(),

  PORT: Joi.number().port().default(3000),
  AUTH_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // Upper bound for one proxied call to the auth-service, in milliseconds.
  AUTH_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(5000),

  USER_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // Upper bound for one proxied call to the user-service, in milliseconds.
  USER_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(5000),

  BOOK_CATALOG_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // Upper bound for one proxied call to the book-catalog-service. Discovery
  // fans out to Google Books with bounded concurrency, so the default is
  // higher than the single-call auth/user proxies.
  BOOK_CATALOG_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(15_000),

  READING_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // Upper bound for one proxied call to the reading-service, in milliseconds.
  READING_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(5000),

  REVIEW_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // Upper bound for one proxied call to the review-service, in milliseconds.
  REVIEW_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(5000),

  SOCIAL_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // Upper bound for one proxied call to the social-service, in milliseconds.
  SOCIAL_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(5000),

  RECOMMENDATION_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // Upper bound for one proxied call to the recommendation-service.
  RECOMMENDATION_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(5000),

  NOTIFICATION_SERVICE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // Upper bound for one proxied call to the notification-service.
  NOTIFICATION_SERVICE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(5000),

  // Defaults: 10 logins / 15 min, 5 registrations / hour, 60 refreshes / 15 min,
  // 5 password-reset requests / hour, 20 verifies / 15 min, 10 completes / 15 min.
  AUTH_RATE_LIMIT_LOGIN_LIMIT: rateLimit(10),
  AUTH_RATE_LIMIT_LOGIN_WINDOW_MS: rateLimitWindowMs(900_000),
  AUTH_RATE_LIMIT_REGISTER_LIMIT: rateLimit(5),
  AUTH_RATE_LIMIT_REGISTER_WINDOW_MS: rateLimitWindowMs(3_600_000),
  AUTH_RATE_LIMIT_REFRESH_LIMIT: rateLimit(60),
  AUTH_RATE_LIMIT_REFRESH_WINDOW_MS: rateLimitWindowMs(900_000),
  AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_LIMIT: rateLimit(5),
  AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_WINDOW_MS:
    rateLimitWindowMs(3_600_000),
  AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_LIMIT: rateLimit(20),
  AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_WINDOW_MS: rateLimitWindowMs(900_000),
  AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_LIMIT: rateLimit(10),
  AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_WINDOW_MS:
    rateLimitWindowMs(900_000),
  // Google OAuth start: same ballpark as login so legitimate retries work,
  // while flooding oauth_states is bounded.
  AUTH_RATE_LIMIT_OAUTH_START_LIMIT: rateLimit(10),
  AUTH_RATE_LIMIT_OAUTH_START_WINDOW_MS: rateLimitWindowMs(900_000),
  // Administrator creation: low ceiling; defaults apply without .env changes.
  AUTH_RATE_LIMIT_ADMIN_CREATE_LIMIT: rateLimit(10),
  AUTH_RATE_LIMIT_ADMIN_CREATE_WINDOW_MS: rateLimitWindowMs(900_000),
  USER_RATE_LIMIT_PROFILE_LOOKUP_LIMIT: rateLimit(60),
  USER_RATE_LIMIT_PROFILE_LOOKUP_WINDOW_MS: rateLimitWindowMs(60_000),
  SOCIAL_RATE_LIMIT_DISCOVERY_LIMIT: rateLimit(60),
  SOCIAL_RATE_LIMIT_DISCOVERY_WINDOW_MS: rateLimitWindowMs(60_000),
  SOCIAL_RATE_LIMIT_FRIEND_REQUEST_LIMIT: rateLimit(30),
  SOCIAL_RATE_LIMIT_FRIEND_REQUEST_WINDOW_MS: rateLimitWindowMs(60_000),
  SOCIAL_RATE_LIMIT_ENGAGEMENT_LIMIT: rateLimit(120),
  SOCIAL_RATE_LIMIT_ENGAGEMENT_WINDOW_MS: rateLimitWindowMs(60_000),
  SOCIAL_RATE_LIMIT_ACTIVITY_READ_LIMIT: rateLimit(120),
  SOCIAL_RATE_LIMIT_ACTIVITY_READ_WINDOW_MS: rateLimitWindowMs(60_000),
  // What to do when the rate-limit store itself fails: `closed` answers 503,
  // `open` lets the request through unlimited.
  AUTH_RATE_LIMIT_STORE_FAILURE_MODE: Joi.string()
    .valid('open', 'closed')
    .default('closed'),
  // Comma-separated IPs/CIDRs of reverse proxies whose X-Forwarded-For may be
  // believed. Empty (the default) trusts no proxy.
  TRUSTED_PROXIES: Joi.string()
    .allow('')
    .default('')
    .custom((value: string, helpers) => {
      try {
        parseTrustedProxies(value);
        return value;
      } catch (error) {
        return helpers.error('any.invalid', {
          reason: error instanceof Error ? error.message : 'invalid entry',
        });
      }
    })
    .messages({
      'any.invalid': '{{#label}} is invalid: {{#reason}}',
    }),
});
