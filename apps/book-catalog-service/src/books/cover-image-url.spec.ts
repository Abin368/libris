import { BadRequestException } from '@nestjs/common';

import {
  assertCoverImageUrl,
  effectiveCoverImageUrl,
} from './cover-image-url.js';

describe('effectiveCoverImageUrl', () => {
  it('prefers the override when present', () => {
    expect(
      effectiveCoverImageUrl(
        'https://books.google.com/provider.jpg',
        'https://cdn.example.com/override.jpg',
      ),
    ).toBe('https://cdn.example.com/override.jpg');
  });

  it('falls back to the provider URL', () => {
    expect(
      effectiveCoverImageUrl('https://books.google.com/provider.jpg', null),
    ).toBe('https://books.google.com/provider.jpg');
  });

  it('returns null when both are absent', () => {
    expect(effectiveCoverImageUrl(null, null)).toBeNull();
  });
});

describe('assertCoverImageUrl', () => {
  it('accepts https image URLs and Google Books hosts', () => {
    expect(
      assertCoverImageUrl('https://cdn.example.com/covers/dune.jpg'),
    ).toBe('https://cdn.example.com/covers/dune.jpg');
    expect(
      assertCoverImageUrl(
        'https://books.google.com/books/content?id=abc&printsec=frontcover',
      ),
    ).toContain('books.google.com');
  });

  it('upgrades http to https', () => {
    expect(assertCoverImageUrl('http://cdn.example.com/cover.png')).toBe(
      'https://cdn.example.com/cover.png',
    );
  });

  it.each([
    'javascript:alert(1)',
    'data:image/png;base64,abc',
    'file:///etc/passwd',
    'https://user:pass@cdn.example.com/cover.jpg',
    'https://localhost/cover.jpg',
    'https://127.0.0.1/cover.jpg',
    'https://192.168.1.10/cover.jpg',
    'https://example.com/about.html',
    'https://example.com/books/dune',
    '',
    'not a url',
  ])('rejects %j', (url) => {
    expect(() => assertCoverImageUrl(url)).toThrow(BadRequestException);
  });

  it('rejects URLs longer than 2048 characters', () => {
    const url = `https://cdn.example.com/${'a'.repeat(2030)}.jpg`;
    expect(() => assertCoverImageUrl(url)).toThrow(BadRequestException);
  });
});
