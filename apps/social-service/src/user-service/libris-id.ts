/**
 * Minimal Libris ID parser for Social Service request validation.
 * User Service remains the source of truth for stored suffixes.
 */
const CROCKFORD_BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LIBRIS_ID_SUFFIX_LENGTH = 8;
const LIBRIS_ID_DISPLAY_PREFIX = 'LB-';
const SUFFIX_PATTERN = new RegExp(
  `^[${CROCKFORD_BASE32_ALPHABET}]{${LIBRIS_ID_SUFFIX_LENGTH}}$`,
);

export function parseLibrisIdInput(raw: string): string | null {
  const trimmed = raw.trim().toUpperCase();
  const withoutPrefix = trimmed.startsWith(LIBRIS_ID_DISPLAY_PREFIX)
    ? trimmed.slice(LIBRIS_ID_DISPLAY_PREFIX.length)
    : trimmed;
  if (!SUFFIX_PATTERN.test(withoutPrefix)) {
    return null;
  }
  return withoutPrefix;
}
