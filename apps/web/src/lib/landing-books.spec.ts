import { describe, expect, it } from 'vitest';

import { LANDING_BOOK_COVERS } from '@/lib/landing-books';

describe('LANDING_BOOK_COVERS', () => {
  it('showcases the five resolved Google Books editions', () => {
    expect(LANDING_BOOK_COVERS).toHaveLength(5);
    expect(LANDING_BOOK_COVERS.map((book) => book.title)).toEqual([
      'Powerless',
      'Onyx Storm',
      'Muse of Nightmares',
      'The Watchmaker of Filigree Street',
      'The Hobbit, Or, There and Back Again',
    ]);
    expect(LANDING_BOOK_COVERS.map((book) => book.author)).toEqual([
      'Lauren Roberts',
      'Rebecca Yarros',
      'Laini Taylor',
      'Natasha Pulley',
      'J. R. R. Tolkien',
    ]);
    expect(LANDING_BOOK_COVERS.map((book) => book.id)).toEqual([
      'QkTAEAAAQBAJ',
      'Vuv4EAAAQBAJ',
      'C9lKDwAAQBAJ',
      'gENiCAAAQBAJ',
      'Ts_gmPmzxtUC',
    ]);
  });

  it('builds cover URLs from Google Books volume IDs', () => {
    const [powerless, ...rest] = LANDING_BOOK_COVERS;
    expect(powerless.coverImageUrl).toBe(
      `https://books.google.com/books/content?id=${powerless.id}&printsec=frontcover&img=1&zoom=1&source=gbs_api`,
    );
    for (const book of rest) {
      expect(book.coverImageUrl).toBe(
        `https://books.google.com/books/content?id=${book.id}&printsec=frontcover&img=1&zoom=2&source=gbs_api`,
      );
    }
  });
});
