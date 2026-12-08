import { generateKeyPairSync } from 'node:crypto';

import {
  normalizePemKey,
  privateKeysAreIdentical,
} from './env.validation.js';

const { privateKey: leftPem } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const { privateKey: rightPem } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

describe('privateKeysAreIdentical', () => {
  it('returns true for identical PEM material', () => {
    expect(privateKeysAreIdentical(leftPem, leftPem)).toBe(true);
  });

  it('returns true when only PEM whitespace differs', () => {
    const padded = ` \n${leftPem.trim().replace(/\n/g, '\n\n\t')} \n`;
    expect(normalizePemKey(padded)).not.toBe(leftPem);
    expect(privateKeysAreIdentical(leftPem, padded)).toBe(true);
  });

  it('returns false for distinct keys', () => {
    expect(privateKeysAreIdentical(leftPem, rightPem)).toBe(false);
  });
});
