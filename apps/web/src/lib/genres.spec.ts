import { describe, expect, it } from 'vitest';

import {
  genresToDiscoveryQuery,
  isSupportedGenreId,
  normalizeGenreIds,
} from '@/lib/genres';

describe('genres', () => {
  it('accepts only supported genre ids', () => {
    expect(isSupportedGenreId('fantasy')).toBe(true);
    expect(isSupportedGenreId('cooking')).toBe(false);
  });

  it('normalizes, dedupes and drops unsupported ids', () => {
    expect(
      normalizeGenreIds(['Fantasy', 'fantasy', 'unknown', ' romance ']),
    ).toEqual(['fantasy', 'romance']);
  });

  it('maps selected genres to discovery query tokens', () => {
    expect(genresToDiscoveryQuery(['science-fiction', 'self-help'])).toBe(
      'science-fiction,self-help',
    );
  });
});
