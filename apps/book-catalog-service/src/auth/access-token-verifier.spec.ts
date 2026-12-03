import { JwtService } from '@nestjs/jwt';

import {
  generateTestKeyPair,
  signHs256Token,
  signTestToken,
  TEST_AUDIENCE,
  TEST_ISSUER,
  TEST_USER_ID,
  unsignedToken,
} from '../../test/support/jwt-test-keys.js';
import { AccessTokenVerifier } from './access-token-verifier.js';
import type { AuthSettings } from './auth-settings.js';

const signing = generateTestKeyPair();
const other = generateTestKeyPair();

describe('AccessTokenVerifier', () => {
  const settings = {
    jwtPublicKey: signing.publicKey,
    jwtIssuer: TEST_ISSUER,
    jwtAudience: TEST_AUDIENCE,
  } as AuthSettings;
  const verifier = new AccessTokenVerifier(new JwtService(), settings);
  const sign = (options?: Parameters<typeof signTestToken>[1]) =>
    signTestToken(signing.privateKey, options);

  it('accepts a valid ES256 token and returns the user id and role', async () => {
    await expect(verifier.verify(sign())).resolves.toEqual({
      id: TEST_USER_ID,
      role: 'USER',
    });
  });

  it('returns ADMIN when the token carries that role', async () => {
    await expect(verifier.verify(sign({ role: 'ADMIN' }))).resolves.toEqual({
      id: TEST_USER_ID,
      role: 'ADMIN',
    });
  });

  it('defaults missing role claims to USER for backward compatibility', async () => {
    await expect(verifier.verify(sign({ role: null }))).resolves.toEqual({
      id: TEST_USER_ID,
      role: 'USER',
    });
  });

  it('accepts any canonical UUID version, in either letter case', async () => {
    const v4 = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

    await expect(verifier.verify(sign({ subject: v4 }))).resolves.toEqual({
      id: v4,
      role: 'USER',
    });
    await expect(
      verifier.verify(sign({ subject: v4.toUpperCase() })),
    ).resolves.toEqual({ id: v4.toUpperCase(), role: 'USER' });
  });

  it('rejects a token signed with a different key', async () => {
    const token = signTestToken(other.privateKey);

    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it('rejects a token whose payload was altered after signing', async () => {
    const [header, , signature] = sign().split('.');
    const payload = Buffer.from(
      JSON.stringify({
        sub: TEST_USER_ID,
        iss: TEST_ISSUER,
        aud: TEST_AUDIENCE,
        exp: 4_102_444_800,
      }),
    ).toString('base64url');

    await expect(
      verifier.verify(`${header}.${payload}.${signature}`),
    ).rejects.toThrow();
  });

  it('rejects an expired token', async () => {
    await expect(verifier.verify(sign({ expiresIn: -10 }))).rejects.toThrow();
  });

  it('rejects a token without an expiry', async () => {
    await expect(verifier.verify(sign({ expiresIn: null }))).rejects.toThrow();
  });

  it('rejects HS256 tokens, including one keyed with the public key PEM', async () => {
    const tokens = [
      signHs256Token('a-symmetric-secret-that-must-not-be-accepted-here'),
      // Classic algorithm-confusion attack.
      signHs256Token(signing.publicKeyPem),
    ];

    for (const token of tokens) {
      await expect(verifier.verify(token)).rejects.toThrow();
    }
  });

  it('rejects an unsigned (alg none) token', async () => {
    await expect(verifier.verify(unsignedToken())).rejects.toThrow();
  });

  it('rejects other algorithms/curves than ES256', async () => {
    const p384 = generateTestKeyPair('secp384r1');
    const verifierP384 = new AccessTokenVerifier(new JwtService(), {
      jwtPublicKey: p384.publicKey,
      jwtIssuer: TEST_ISSUER,
      jwtAudience: TEST_AUDIENCE,
    } as AuthSettings);
    const es384 = signTestToken(p384.privateKey, { algorithm: 'ES384' });

    await expect(verifierP384.verify(es384)).rejects.toThrow();
  });

  it('rejects a wrong issuer and a wrong audience', async () => {
    await expect(
      verifier.verify(sign({ issuer: 'wrong-issuer' })),
    ).rejects.toThrow();
    await expect(
      verifier.verify(sign({ audience: 'wrong-audience' })),
    ).rejects.toThrow();
  });

  it('rejects a token without a subject', async () => {
    await expect(verifier.verify(sign({ subject: null }))).rejects.toThrow();
  });

  it.each([
    'someone-else',
    '123',
    '',
    ' ',
    'not-a-uuid',
    `${TEST_USER_ID} `,
    ` ${TEST_USER_ID}`,
    `${TEST_USER_ID}-extra`,
    TEST_USER_ID.replaceAll('-', ''),
    '00000000-0000-0000-0000-000000000000',
    '0192f5a0-0000-7000-c000-000000000001',
    'g192f5a0-0000-7000-8000-000000000001',
    '../../etc/passwd',
  ])('rejects the non-UUID subject %j', async (subject) => {
    await expect(verifier.verify(sign({ subject }))).rejects.toThrow();
  });

  it('rejects garbage that is not a JWT', async () => {
    for (const token of ['garbage', 'a.b.c', 'a.b', '...']) {
      await expect(verifier.verify(token)).rejects.toThrow();
    }
  });

  it('is verify-only: it exposes no signing capability', () => {
    expect(Object.getOwnPropertyNames(AccessTokenVerifier.prototype)).toEqual([
      'constructor',
      'verify',
    ]);
    expect(Object.keys(settings)).not.toContain('jwtPrivateKey');
  });
});
