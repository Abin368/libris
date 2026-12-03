import { describe, expect, it } from 'vitest';

import {
  discoveryCategoryHref,
  DISCOVERY_CATEGORIES,
  resolveDiscoveryCategory,
} from '@/lib/discovery-categories';

describe('discovery categories', () => {
  it('resolves friendly slugs used in /discover routes', () => {
    expect(resolveDiscoveryCategory('mystery')?.id).toBe('mystery-thriller');
    expect(resolveDiscoveryCategory('romance')?.slug).toBe('romance');
    expect(resolveDiscoveryCategory('fantasy')?.query).toBe('subject:fantasy');
    expect(resolveDiscoveryCategory('science-fiction')?.title).toBe(
      'Science Fiction',
    );
  });

  it('resolves section ids and aliases without hardcoding a single genre', () => {
    expect(DISCOVERY_CATEGORIES.length).toBeGreaterThan(1);
    expect(resolveDiscoveryCategory('mystery-thriller')?.slug).toBe('mystery');
    expect(resolveDiscoveryCategory('sci-fi')?.id).toBe('science-fiction');
    expect(resolveDiscoveryCategory('tech')?.id).toBe('technology');
  });

  it('returns null for unknown categories', () => {
    expect(resolveDiscoveryCategory('unknown-genre')).toBeNull();
    expect(resolveDiscoveryCategory(undefined)).toBeNull();
  });

  it('builds view-more hrefs from discovery section ids', () => {
    expect(discoveryCategoryHref('romance')).toBe('/discover/romance');
    expect(discoveryCategoryHref('mystery-thriller')).toBe('/discover/mystery');
    expect(discoveryCategoryHref('missing')).toBeNull();
  });
});
