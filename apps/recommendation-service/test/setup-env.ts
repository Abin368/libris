import { e2eKeys } from './support/e2e-keys.js';
import { toEnvValue } from './support/jwt-test-keys.js';

process.env.JWT_ACCESS_PUBLIC_KEY = toEnvValue(e2eKeys.publicKeyPem);

process.env.RECOMMENDATION_DATABASE_URL =
  'postgresql://recommendation:unused@127.0.0.1:1/recommendation_db?schema=public';

process.env.USER_SERVICE_URL = 'http://127.0.0.1:3002';
process.env.USER_SERVICE_TIMEOUT_MS = '1000';

process.env.READING_SERVICE_URL = 'http://127.0.0.1:3005';
process.env.READING_SERVICE_TIMEOUT_MS = '1000';

process.env.REVIEW_SERVICE_URL = 'http://127.0.0.1:3006';
process.env.REVIEW_SERVICE_TIMEOUT_MS = '1000';

process.env.BOOK_CATALOG_SERVICE_URL = 'http://127.0.0.1:3003';
process.env.BOOK_CATALOG_TIMEOUT_MS = '1000';

process.env.JWT_ISSUER = 'libris-auth';
process.env.JWT_AUDIENCE = 'libris-api';

process.env.RECOMMENDATION_CONSUMER_ENABLED = 'false';