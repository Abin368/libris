import type { ConfigService } from '@nestjs/config';

import {
  generateTestKeyPair,
  toEnvValue,
} from '../../test/support/jwt-test-keys.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { AuthSettings } from './auth-settings.js';

const { publicKey, publicKeyPem } = generateTestKeyPair();

const settingsFor = (values: Partial<EnvironmentVariables>) =>
  new AuthSettings({
    get: (key: keyof EnvironmentVariables) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>);

describe('AuthSettings', () => {
  it('exposes the public key, issuer and audience', () => {
    const settings = settingsFor({
      JWT_ACCESS_PUBLIC_KEY: publicKeyPem,
      JWT_ISSUER: 'libris-auth',
      JWT_AUDIENCE: 'libris-api',
    });

    expect(settings.jwtPublicKey.type).toBe('public');
    expect(settings.jwtPublicKey.equals(publicKey)).toBe(true);
    expect(settings.jwtIssuer).toBe('libris-auth');
    expect(settings.jwtAudience).toBe('libris-api');
  });

  it('accepts a key with escaped newlines, as written in a .env file', () => {
    const settings = settingsFor({
      JWT_ACCESS_PUBLIC_KEY: toEnvValue(publicKeyPem),
      JWT_ISSUER: 'i',
      JWT_AUDIENCE: 'a',
    });

    expect(settings.jwtPublicKey.equals(publicKey)).toBe(true);
  });

  it('holds no private key', () => {
    const settings = settingsFor({
      JWT_ACCESS_PUBLIC_KEY: publicKeyPem,
      JWT_ISSUER: 'i',
      JWT_AUDIENCE: 'a',
    });

    expect(Object.keys(settings).sort()).toEqual([
      'jwtAudience',
      'jwtIssuer',
      'jwtPublicKey',
    ]);
  });
});
