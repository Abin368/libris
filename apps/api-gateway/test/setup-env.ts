// Test-only defaults so the e2e suites can boot AppModule on a machine (or CI
// runner) without any .env file. Real environment variables, and therefore
// anything a developer exported, take precedence. The proxy tests point the
// gateway at a local mock server, so this URL is never contacted.
process.env.POSTGRES_HOST ??= 'localhost';
process.env.POSTGRES_PORT ??= '5435';
process.env.AUTH_SERVICE_URL ??= 'http://127.0.0.1:3001';
process.env.USER_SERVICE_URL ??= 'http://127.0.0.1:3002';
process.env.BOOK_CATALOG_SERVICE_URL ??= 'http://127.0.0.1:3003';
process.env.READING_SERVICE_URL ??= 'http://127.0.0.1:3005';
process.env.REVIEW_SERVICE_URL ??= 'http://127.0.0.1:3006';
process.env.SOCIAL_SERVICE_URL ??= 'http://127.0.0.1:3007';
process.env.RECOMMENDATION_SERVICE_URL ??= 'http://127.0.0.1:3008';

// The proxy tests send many requests to the same endpoints from one address.
// Raise the rate limits so they never interfere; rate-limit.e2e-spec.ts
// overrides RateLimitSettings with small limits to test limiting itself.
process.env.AUTH_RATE_LIMIT_LOGIN_LIMIT ??= '100000';
process.env.AUTH_RATE_LIMIT_REGISTER_LIMIT ??= '100000';
process.env.AUTH_RATE_LIMIT_REFRESH_LIMIT ??= '100000';
process.env.AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_LIMIT ??= '100000';
process.env.AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_LIMIT ??= '100000';
process.env.AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_LIMIT ??= '100000';
process.env.AUTH_RATE_LIMIT_OAUTH_START_LIMIT ??= '100000';
process.env.USER_RATE_LIMIT_PROFILE_LOOKUP_LIMIT ??= '100000';
process.env.SOCIAL_RATE_LIMIT_DISCOVERY_LIMIT ??= '100000';
process.env.SOCIAL_RATE_LIMIT_FRIEND_REQUEST_LIMIT ??= '100000';
process.env.SOCIAL_RATE_LIMIT_ENGAGEMENT_LIMIT ??= '100000';
process.env.SOCIAL_RATE_LIMIT_ACTIVITY_READ_LIMIT ??= '100000';
