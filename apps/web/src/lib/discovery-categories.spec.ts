import { describe, expect, it } from 'vitest';

import {
  discoveryCategoryHref,
  DISCOVERY_CATEGORIES,
  resolveDiscoveryCategory,
} from '@/lib/discovery-categories';

describe('discovery categories', () => {
  it('resolves featured shelves and genre slugs', () => {
    expect(resolveDiscoveryCategory('latest-releases')?.orderBy).toBe('newest');
    expect(resolveDiscoveryCategory('latest-releases')?.rankBy).toBe('newest');
    expect(resolveDiscoveryCategory('latest-releases')?.query).toBe('fiction');
    expect(resolveDiscoveryCategory('popular')?.rankBy).toBe('popularity');
    expect(resolveDiscoveryCategory('mystery')?.id).toBe('mystery-thriller');
    expect(resolveDiscoveryCategory('mystery')?.orderBy).toBe('newest');
    expect(resolveDiscoveryCategory('romance')?.slug).toBe('romance');
    expect(resolveDiscoveryCategory('fantasy')?.query).toBe('fantasy');
    expect(resolveDiscoveryCategory('fantasy')?.orderBy).toBe('newest');
    expect(resolveDiscoveryCategory('science-fiction')?.title).toBe(
      'Science Fiction',
    );
    expect(resolveDiscoveryCategory('fiction')?.title).toBe('New Fiction');
    expect(resolveDiscoveryCategory('fiction')?.orderBy).toBe('newest');
  });

  it('resolves section ids and aliases without hardcoding a single genre', () => {
    expect(DISCOVERY_CATEGORIES.length).toBeGreaterThan(1);
    expect(resolveDiscoveryCategory('mystery-thriller')?.slug).toBe('mystery');
    expect(resolveDiscoveryCategory('sci-fi')?.id).toBe('science-fiction');
    expect(resolveDiscoveryCategory('tech')?.id).toBe('technology');
    expect(resolveDiscoveryCategory('newest')?.id).toBe('latest-releases');
    expect(resolveDiscoveryCategory('bestsellers')?.id).toBe('popular-books');
  });

  it('returns null for unknown categories', () => {
    expect(resolveDiscoveryCategory('unknown-genre')).toBeNull();
    expect(resolveDiscoveryCategory(undefined)).toBeNull();
  });

  it('builds view-more hrefs from discovery section ids', () => {
    expect(discoveryCategoryHref('latest-releases')).toBe(
      '/discover/latest-releases',
    );
    expect(discoveryCategoryHref('popular-books')).toBe('/discover/popular');
    expect(discoveryCategoryHref('romance')).toBe('/discover/romance');
    expect(discoveryCategoryHref('mystery-thriller')).toBe('/discover/mystery');
    expect(discoveryCategoryHref('missing')).toBeNull();
  });
});
