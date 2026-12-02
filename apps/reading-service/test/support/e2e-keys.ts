import { generateTestKeyPair } from './jwt-test-keys.js';

/**
 * The e2e suites' signing key pair, generated once per test file. `setup-env.ts`
 * hands the public half to the app through the environment; tests import this
 * module to sign tokens with the private half.
 */
export const e2eKeys = generateTestKeyPair();
