import { e2eKeys } from './support/e2e-keys.js';
import { toEnvValue } from './support/jwt-test-keys.js';

process.env.JWT_ACCESS_PUBLIC_KEY = toEnvValue(e2eKeys.publicKeyPem);

process.env.NOTIFICATION_DATABASE_URL =
  'postgresql://notification:unused@127.0.0.1:1/notification_db?schema=public';

process.env.JWT_ISSUER = 'libris-auth';
process.env.JWT_AUDIENCE = 'libris-api';

process.env.NOTIFICATION_CONSUMER_ENABLED = 'false';
