import Joi from 'joi';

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
}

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
});
