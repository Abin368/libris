import { describe, expect, it, vi } from 'vitest';

import {
  CROCKFORD_BASE32_ALPHABET,
  formatLibrisId,
  generateLibrisIdSuffix,
  isValidLibrisIdSuffix,
  LIBRIS_ID_SUFFIX_LENGTH,
  parseLibrisIdInput,
} from './libris-id.js';

describe('libris-id', () => {
  describe('generateLibrisIdSuffix', () => {
    it('returns an 8-character Crockford Base32 suffix', () => {
      const suffix = generateLibrisIdSuffix();
      expect(suffix).toHaveLength(LIBRIS_ID_SUFFIX_LENGTH);
      expect(isValidLibrisIdSuffix(suffix)).toBe(true);
    });

    it('uses only the Crockford alphabet', () => {
      const alphabet = new Set(CROCKFORD_BASE32_ALPHABET.split(''));
      for (let i = 0; i < 50; i += 1) {
        for (const char of generateLibrisIdSuffix()) {
          expect(alphabet.has(char)).toBe(true);
        }
      }
    });

    it('never includes ambiguous I, L, O, or U', () => {
      vi.spyOn(Math, 'random'); // ensure crypto path is used; no Math.random
      for (let i = 0; i < 100; i += 1) {
        expect(generateLibrisIdSuffix()).not.toMatch(/[ILOU]/);
      }
    });
  });

  describe('formatLibrisId', () => {
    it('prefixes a valid suffix with LB-', () => {
      expect(formatLibrisId('K7M2N9PR')).toBe('LB-K7M2N9PR');
    });

    it('rejects invalid suffixes', () => {
      expect(() => formatLibrisId('SHORT')).toThrow('Invalid Libris ID suffix');
      expect(() => formatLibrisId('IIIIIIII')).toThrow('Invalid Libris ID suffix');
      expect(() => formatLibrisId('lb-k7m2n9pr')).toThrow('Invalid Libris ID suffix');
    });
  });

  describe('parseLibrisIdInput', () => {
    it('accepts bare suffixes and LB- prefixed values case-insensitively', () => {
      expect(parseLibrisIdInput('K7M2N9PR')).toBe('K7M2N9PR');
      expect(parseLibrisIdInput('lb-k7m2n9pr')).toBe('K7M2N9PR');
      expect(parseLibrisIdInput(' LB-K7M2N9PR ')).toBe('K7M2N9PR');
    });

    it('rejects malformed values', () => {
      expect(parseLibrisIdInput('')).toBeNull();
      expect(parseLibrisIdInput('LB-')).toBeNull();
      expect(parseLibrisIdInput('LB-TOO-LONG1')).toBeNull();
      expect(parseLibrisIdInput('NOTVALID!')).toBeNull();
      expect(parseLibrisIdInput('IIIIIIII')).toBeNull();
    });
  });
});
