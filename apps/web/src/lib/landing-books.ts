export interface LandingBookCover {
  id: string;
  title: string;
  author: string;
  coverImageUrl: string;
}

function coverUrl(id: string, zoom: 1 | 2 = 2): string {
  return `https://books.google.com/books/content?id=${id}&printsec=frontcover&img=1&zoom=${zoom}&source=gbs_api`;
}

/**
 * Static showcase covers for the public landing page.
 * Volume IDs were resolved against Google Books (title + author / ISBN-matched
 * English editions). Cover URLs use the same Google Books content CDN already
 * allowed in next.config.ts and do not require API auth.
 *
 * Powerless (hardcover `QkTAEAAAQBAJ`) only serves a usable cover at zoom=1;
 * higher zooms return a blank title-page proof, so keep that entry at zoom=1.
 */
export const LANDING_BOOK_COVERS: LandingBookCover[] = [
  {
    id: 'QkTAEAAAQBAJ',
    title: 'Powerless',
    author: 'Lauren Roberts',
    coverImageUrl: coverUrl('QkTAEAAAQBAJ', 1),
  },
  {
    id: 'Vuv4EAAAQBAJ',
    title: 'Onyx Storm',
    author: 'Rebecca Yarros',
    coverImageUrl: coverUrl('Vuv4EAAAQBAJ'),
  },
  {
    id: 'C9lKDwAAQBAJ',
    title: 'Muse of Nightmares',
    author: 'Laini Taylor',
    coverImageUrl: coverUrl('C9lKDwAAQBAJ'),
  },
  {
    id: 'gENiCAAAQBAJ',
    title: 'The Watchmaker of Filigree Street',
    author: 'Natasha Pulley',
    coverImageUrl: coverUrl('gENiCAAAQBAJ'),
  },
  {
    id: 'Ts_gmPmzxtUC',
    title: 'The Hobbit, Or, There and Back Again',
    author: 'J. R. R. Tolkien',
    coverImageUrl: coverUrl('Ts_gmPmzxtUC'),
  },
];
