import { generateKeyPairSync, randomBytes } from 'node:crypto';

// Test-only ephemeral EC P-256 private key so the e2e suites can boot AppModule
// without a developer having to configure a key or commit a hardcoded private
// key. Real environment variables (and therefore anything a developer exported)
// take precedence. Encoded with escaped `\n` to exercise the single-line .env
// format used in local development.
if (!process.env.JWT_ACCESS_PRIVATE_KEY) {
  const { privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  process.env.JWT_ACCESS_PRIVATE_KEY = privateKey.trim().replace(/\n/g, '\\n');
}

if (!process.env.OTP_HASH_PEPPER) {
  process.env.OTP_HASH_PEPPER = randomBytes(32).toString('hex');
}

if (!process.env.EMAIL_PROVIDER) {
  process.env.EMAIL_PROVIDER = 'console';
}
