import {
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';

import { JwtService } from '@nestjs/jwt';

// Test-only helpers. Every key pair is generated in memory, per test run, so
// no private key is ever hardcoded or written to disk. Signing lives here (not
// in the service): Book Catalog Service itself can only verify.

export const TEST_ISSUER = 'libris-auth';
export const TEST_AUDIENCE = 'libris-api';
export const TEST_USER_ID = '0192f5a0-0000-7000-8000-000000000001';

export interface TestKeyPair {
  privateKey: KeyObject;
  publicKey: KeyObject;
  /** SPKI PEM with real line breaks. */
  publicKeyPem: string;
}

export function generateTestKeyPair(
  namedCurve: 'prime256v1' | 'secp384r1' = 'prime256v1',
): TestKeyPair {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve });
  const publicKey = createPublicKey(privateKey);
  return {
    privateKey,
    publicKey,
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }) as string,
  };
}

/** Formats a PEM for a single-line `.env` value (escaped `\n`). */
export function toEnvValue(pem: string): string {
  return pem.trim().replace(/\n/g, '\\n');
}

export interface TestTokenOptions {
  issuer?: string;
  audience?: string;
  /** `null` omits the `sub` claim. */
  subject?: string | null;
  /** Role claim; omit with `null` to simulate older tokens. */
  role?: 'USER' | 'ADMIN' | null;
  /** Seconds from now (negative = already expired); `null` omits `exp`. */
  expiresIn?: number | null;
  algorithm?: 'ES256' | 'ES384';
}

const jwt = new JwtService();

/** Signs an access token the way Auth Service does (ES256, iss, aud, sub, role, exp). */
export function signTestToken(
  privateKey: KeyObject,
  options: TestTokenOptions = {},
): string {
  const { subject = TEST_USER_ID, expiresIn = 900, role = 'USER' } = options;
  return jwt.sign(
    role === null ? {} : { role },
    {
      privateKey,
      algorithm: options.algorithm ?? 'ES256',
      issuer: options.issuer ?? TEST_ISSUER,
      audience: options.audience ?? TEST_AUDIENCE,
      ...(subject === null ? {} : { subject }),
      ...(expiresIn === null ? {} : { expiresIn }),
    },
  );
}

/** An HS256 token using the given HMAC secret (e.g. the public key PEM). */
export function signHs256Token(secret: string): string {
  return jwt.sign(
    {},
    {
      secret,
      algorithm: 'HS256',
      issuer: TEST_ISSUER,
      audience: TEST_AUDIENCE,
      subject: TEST_USER_ID,
      expiresIn: 900,
    },
  );
}

/** An unsigned `alg: none` token with otherwise valid claims. */
export function unsignedToken(): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'none', typ: 'JWT' });
  const payload = encode({
    sub: TEST_USER_ID,
    iss: TEST_ISSUER,
    aud: TEST_AUDIENCE,
    exp: 4_102_444_800,
  });
  return `${header}.${payload}.`;
}
