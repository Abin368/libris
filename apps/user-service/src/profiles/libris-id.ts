import { randomInt } from 'node:crypto';

/**
 * Crockford Base32 alphabet (excludes I, L, O, U to avoid ambiguous glyphs).
 * Stored IDs are always uppercase 8-character suffixes from this set.
 */
export const CROCKFORD_BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export const LIBRIS_ID_SUFFIX_LENGTH = 8;

/** Display prefix only — never persisted. */
export const LIBRIS_ID_DISPLAY_PREFIX = 'LB-';

/** Bounded retries when a generated suffix collides with an existing row. */
export const LIBRIS_ID_MAX_GENERATION_ATTEMPTS = 10;

const SUFFIX_PATTERN = new RegExp(
  `^[${CROCKFORD_BASE32_ALPHABET}]{${LIBRIS_ID_SUFFIX_LENGTH}}$`,
);

export class LibrisIdCollisionExhaustedError extends Error {
  constructor() {
    super('Could not allocate a unique Libris ID after bounded retries');
    this.name = 'LibrisIdCollisionExhaustedError';
  }
}

/**
 * Cryptographically secure random 8-character Crockford Base32 suffix.
 * Does not consult the database — callers must enforce uniqueness.
 */
export function generateLibrisIdSuffix(): string {
  let suffix = '';
  for (let i = 0; i < LIBRIS_ID_SUFFIX_LENGTH; i += 1) {
    suffix += CROCKFORD_BASE32_ALPHABET[randomInt(CROCKFORD_BASE32_ALPHABET.length)];
  }
  return suffix;
}

/** Formats a stored suffix as `LB-XXXXXXXX` for API responses and UI. */
export function formatLibrisId(suffix: string): string {
  if (!isValidLibrisIdSuffix(suffix)) {
    throw new Error('Invalid Libris ID suffix');
  }
  return `${LIBRIS_ID_DISPLAY_PREFIX}${suffix}`;
}

export function isValidLibrisIdSuffix(value: string): boolean {
  return SUFFIX_PATTERN.test(value);
}

/**
 * Normalises a path/query Libris ID to the stored 8-character suffix.
 * Accepts `XXXXXXXX` or `LB-XXXXXXXX` (case-insensitive). Returns null if invalid.
 */
export function parseLibrisIdInput(raw: string): string | null {
  const trimmed = raw.trim().toUpperCase();
  const withoutPrefix = trimmed.startsWith(LIBRIS_ID_DISPLAY_PREFIX)
    ? trimmed.slice(LIBRIS_ID_DISPLAY_PREFIX.length)
    : trimmed;
  if (!isValidLibrisIdSuffix(withoutPrefix)) {
    return null;
  }
  return withoutPrefix;
}
