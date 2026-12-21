import { e2eKeys } from './support/e2e-keys.js';
import { toEnvValue } from './support/jwt-test-keys.js';

// Test-only ephemeral key so the e2e suites can boot AppModule without a
// developer configuring a key or us committing one. Only the *public* key goes
// into the environment (escaped `\n`, like a single-line local `.env`); the
// private half stays in memory in `e2eKeys` so tests can sign tokens. This
// deliberately overrides any exported JWT_ACCESS_PUBLIC_KEY: the tests need a
// key whose private half they hold.
process.env.JWT_ACCESS_PUBLIC_KEY = toEnvValue(e2eKeys.publicKeyPem);

// The e2e suites boot AppModule against PostgreSQL only. With the publisher
// off, no RabbitMQ URL is required and (from the later outbox tasks on) no
// background polling or broker connection runs during these suites. Like the
// key above, this overrides anything exported in the shell.
process.env.OUTBOX_PUBLISHER_ENABLED = 'false';
process.env.PROFILE_PROVISIONING_CONSUMER_ENABLED = 'false';
process.env.BLOCK_PROJECTION_CONSUMER_ENABLED = 'false';
