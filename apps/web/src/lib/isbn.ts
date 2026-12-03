/**
 * ISBN helpers for discovery search. Normalisation strips spaces/hyphens;
 * checksum validation distinguishes likely ISBNs from plain digit strings.
 */

export type SearchQueryClassification =
  | {
      kind: 'text';
      /** Value sent to Google Books via the catalog search API. */
      apiQuery: string;
      /** Original trimmed user input (never auto-replaced in the field). */
      displayQuery: string;
    }
  | {
      kind: 'isbn';
      apiQuery: string;
      displayQuery: string;
      isbnType: 'ISBN-10' | 'ISBN-13';
      normalized: string;
    }
  | {
      kind: 'invalid-isbn';
      apiQuery: string;
      displayQuery: string;
      normalized: string;
    };

export function normalizeIsbnDigits(value: string): string {
  return value.replace(/[-\s]/g, '').toUpperCase();
}

export function isIsbn10ChecksumValid(normalized: string): boolean {
  if (!/^\d{9}[\dX]$/.test(normalized)) {
    return false;
  }
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(normalized[i]) * (10 - i);
  }
  const check = normalized[9] === 'X' ? 10 : Number(normalized[9]);
  sum += check;
  return sum % 11 === 0;
}

export function isIsbn13ChecksumValid(normalized: string): boolean {
  if (!/^\d{13}$/.test(normalized)) {
    return false;
  }
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(normalized[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(normalized[12]);
}

/**
 * Looks like an ISBN candidate after stripping separators (10 or 13 chars).
 * Does not validate checksum.
 */
export function looksLikeIsbnCandidate(normalized: string): boolean {
  return /^\d{9}[\dX]$/.test(normalized) || /^\d{13}$/.test(normalized);
}

/**
 * Classifies a discovery search string for API routing and empty-state copy.
 * Valid ISBNs are sent as Google Books `isbn:` queries; invalid ISBN-shaped
 * input is still searched as plain text so behaviour stays graceful.
 */
export function classifySearchQuery(raw: string): SearchQueryClassification {
  const displayQuery = raw.trim();
  if (!displayQuery) {
    return { kind: 'text', apiQuery: '', displayQuery: '' };
  }

  const strippedPrefix = displayQuery.replace(/^isbn\s*:\s*/i, '').trim();
  const normalized = normalizeIsbnDigits(strippedPrefix);

  if (/^\d{13}$/.test(normalized)) {
    if (isIsbn13ChecksumValid(normalized)) {
      return {
        kind: 'isbn',
        apiQuery: `isbn:${normalized}`,
        displayQuery,
        isbnType: 'ISBN-13',
        normalized,
      };
    }
    return {
      kind: 'invalid-isbn',
      apiQuery: displayQuery,
      displayQuery,
      normalized,
    };
  }

  if (/^\d{9}[\dX]$/.test(normalized)) {
    if (isIsbn10ChecksumValid(normalized)) {
      return {
        kind: 'isbn',
        apiQuery: `isbn:${normalized}`,
        displayQuery,
        isbnType: 'ISBN-10',
        normalized,
      };
    }
    return {
      kind: 'invalid-isbn',
      apiQuery: displayQuery,
      displayQuery,
      normalized,
    };
  }

  return {
    kind: 'text',
    apiQuery: displayQuery,
    displayQuery,
  };
}
