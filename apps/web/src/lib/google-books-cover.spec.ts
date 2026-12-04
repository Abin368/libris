import { describe, expect, it } from 'vitest';

import {
  googleBooksSafeCoverUrl,
  googleBooksSharperCoverUrl,
  isUsableCoverAspect,
} from '@/lib/google-books-cover';

describe('isUsableCoverAspect', () => {
  it('accepts portrait covers', () => {
    expect(isUsableCoverAspect(300, 477)).toBe(true);
    expect(isUsableCoverAspect(575, 926)).toBe(true);
  });

  it('rejects Google Books horizontal placeholder strips', () => {
    expect(isUsableCoverAspect(575, 92)).toBe(false);
    expect(isUsableCoverAspect(128, 0)).toBe(false);
  });
});

describe('googleBooksSharperCoverUrl', () => {
  it('upgrades soft zoom=1 covers to zoom=2 and strips edge', () => {
    expect(
      googleBooksSharperCoverUrl(
        'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api',
      ),
    ).toBe(
      'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&zoom=2&source=gbs_api',
    );
  });

  it('upgrades zoom=5 and missing zoom to zoom=2', () => {
    expect(
      googleBooksSharperCoverUrl(
        'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&zoom=5&source=gbs_api',
      ),
    ).toContain('zoom=2');
    expect(
      googleBooksSharperCoverUrl(
        'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&source=gbs_api',
      ),
    ).toContain('zoom=2');
  });

  it('leaves already-sharp zooms alone', () => {
    const zoom3 =
      'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&zoom=3&source=gbs_api';
    expect(googleBooksSharperCoverUrl(zoom3)).toBe(zoom3);
  });

  it('does not rewrite non-Google cover hosts', () => {
    const other = 'https://cdn.example.com/cover.jpg?zoom=1';
    expect(googleBooksSharperCoverUrl(other)).toBe(other);
  });
});

describe('googleBooksSafeCoverUrl', () => {
  it('rewrites higher zoom Google covers to zoom=1 and strips edge', () => {
    expect(
      googleBooksSafeCoverUrl(
        'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&zoom=3&edge=curl&source=gbs_api',
      ),
    ).toBe(
      'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api',
    );
  });

  it('returns null when already at zoom=1', () => {
    expect(
      googleBooksSafeCoverUrl(
        'https://books.google.com/books/content?id=GZAoAQAAIAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api',
      ),
    ).toBeNull();
  });

  it('returns null for non-Google cover hosts', () => {
    expect(
      googleBooksSafeCoverUrl('https://cdn.example.com/cover.jpg?zoom=3'),
    ).toBeNull();
  });
});
