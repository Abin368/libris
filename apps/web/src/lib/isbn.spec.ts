import { describe, expect, it } from 'vitest';

import {
  classifySearchQuery,
  isIsbn10ChecksumValid,
  isIsbn13ChecksumValid,
  normalizeIsbnDigits,
} from '@/lib/isbn';

describe('isbn helpers', () => {
  it('normalises spaces and hyphens', () => {
    expect(normalizeIsbnDigits('978-0-13-468599-1')).toBe('9780134685991');
    expect(normalizeIsbnDigits('0 306 40615 2')).toBe('0306406152');
    expect(normalizeIsbnDigits('030640615x')).toBe('030640615X');
  });

  it('validates ISBN-10 and ISBN-13 checksums', () => {
    expect(isIsbn10ChecksumValid('0306406152')).toBe(true);
    expect(isIsbn10ChecksumValid('0306406153')).toBe(false);
    expect(isIsbn13ChecksumValid('9780134685991')).toBe(true);
    expect(isIsbn13ChecksumValid('9780134685992')).toBe(false);
  });

  it('classifies valid ISBN-10/13 as isbn: Google Books queries', () => {
    expect(classifySearchQuery('978-0-13-468599-1')).toEqual({
      kind: 'isbn',
      apiQuery: 'isbn:9780134685991',
      displayQuery: '978-0-13-468599-1',
      isbnType: 'ISBN-13',
      normalized: '9780134685991',
    });

    expect(classifySearchQuery('isbn:0306406152')).toEqual({
      kind: 'isbn',
      apiQuery: 'isbn:0306406152',
      displayQuery: 'isbn:0306406152',
      isbnType: 'ISBN-10',
      normalized: '0306406152',
    });
  });

  it('keeps invalid ISBN-shaped input as plain text search', () => {
    const result = classifySearchQuery('9780134685992');
    expect(result.kind).toBe('invalid-isbn');
    expect(result.apiQuery).toBe('9780134685992');
    expect(result.displayQuery).toBe('9780134685992');
  });

  it('leaves title and author queries unchanged', () => {
    expect(classifySearchQuery('  Toni Morrison  ')).toEqual({
      kind: 'text',
      apiQuery: 'Toni Morrison',
      displayQuery: 'Toni Morrison',
    });
  });
});
