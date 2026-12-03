import {
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';

import { JwtService } from '@nestjs/jwt';

export const TEST_ISSUER = 'libris-auth';
export const TEST_AUDIENCE = 'libris-api';
export const TEST_USER_ID = '0192f5a0-0000-7000-8000-000000000001';

export interface TestKeyPair {
  privateKey: KeyObject;
  publicKey: KeyObject;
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

export function toEnvValue(pem: string): string {
  return pem.trim().replace(/\n/g, '\\n');
}

export interface TestTokenOptions {
  issuer?: string;
  audience?: string;
  subject?: string | null;
  expiresIn?: number | null;
  algorithm?: 'ES256' | 'ES384';
}

const jwt = new JwtService();

export function signTestToken(
  privateKey: KeyObject,
  options: TestTokenOptions = {},
): string {
  const { subject = TEST_USER_ID, expiresIn = 900 } = options;
  return jwt.sign(
    {},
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