/**
 * Turns Google Books HTML descriptions into readable plain-text paragraphs.
 * Tags are removed (never rendered as markup); block breaks become newlines.
 */

const BLOCK_BREAK_TAGS =
  /<\/?(?:p|div|br|li|h[1-6]|blockquote|tr|section|article)(?:\s[^>]*)?\/?>/gi;

const ANY_TAG = /<\/?[a-zA-Z][^>]*>/g;

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => {
      return ENTITY_MAP[name.toLowerCase()] ?? match;
    });
}

/**
 * Returns non-empty paragraphs after stripping HTML from a book description.
 */
export function htmlDescriptionToParagraphs(
  raw: string | null | undefined,
): string[] {
  if (!raw) {
    return [];
  }

  const withBreaks = raw.replace(BLOCK_BREAK_TAGS, '\n');
  const withoutTags = withBreaks.replace(ANY_TAG, '');
  const decoded = decodeHtmlEntities(withoutTags);

  return decoded
    .split(/\n+/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
