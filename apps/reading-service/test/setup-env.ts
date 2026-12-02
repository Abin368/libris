import { e2eKeys } from './support/e2e-keys.js';
import { toEnvValue } from './support/jwt-test-keys.js';

// Test-only ephemeral key so the e2e suites can boot AppModule without a
// developer configuring a key or us committing one. Only the *public* key goes
// into the environment (escaped `\n`, like a single-line local `.env`); the
// private half stays in memory in `e2eKeys` so tests can sign tokens. This
// deliberately overrides any exported JWT_ACCESS_PUBLIC_KEY: the tests need a
// key whose private half they hold.
process.env.JWT_ACCESS_PUBLIC_KEY = toEnvValue(e2eKeys.publicKeyPem);

// A syntactically valid URL so Joi accepts the app. E2E stubs Prisma `$connect`
// and never opens this database, so reading_db is neither created nor queried.
process.env.READING_DATABASE_URL =
  'postgresql://reading:unused@127.0.0.1:1/reading_db?schema=public';

process.env.BOOK_CATALOG_SERVICE_URL = 'http://127.0.0.1:3003';
process.env.BOOK_CATALOG_TIMEOUT_MS = '1000';

process.env.JWT_ISSUER = 'libris-auth';
process.env.JWT_AUDIENCE = 'libris-api';
