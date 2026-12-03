export interface LandingBookCover {
  id: string;
  title: string;
  author: string;
  coverImageUrl: string;
}

function coverUrl(id: string): string {
  return `https://books.google.com/books/content?id=${id}&printsec=frontcover&img=1&zoom=1&source=gbs_api`;
}

/**
 * Static showcase covers for the public landing page.
 * Uses the same Google Books content CDN already allowed in next.config.ts.
 * These image URLs are publicly fetchable; they do not require API auth.
 */
export const LANDING_BOOK_COVERS: LandingBookCover[] = [
  {
    id: 'PGR2AwAAQBAJ',
    title: 'To Kill a Mockingbird',
    author: 'Harper Lee',
    coverImageUrl: coverUrl('PGR2AwAAQBAJ'),
  },
  {
    id: 'kotPYEqx7ksC',
    title: '1984',
    author: 'George Orwell',
    coverImageUrl: coverUrl('kotPYEqx7ksC'),
  },
  {
    id: 's1gVAAAAYAAJ',
    title: 'Pride and Prejudice',
    author: 'Jane Austen',
    coverImageUrl: coverUrl('s1gVAAAAYAAJ'),
  },
  {
    id: 'pD6arNyKyi8C',
    title: 'The Hobbit',
    author: 'J.R.R. Tolkien',
    coverImageUrl: coverUrl('pD6arNyKyi8C'),
  },
  {
    id: 'B1hSG45JZUAC',
    title: 'Dune',
    author: 'Frank Herbert',
    coverImageUrl: coverUrl('B1hSG45JZUAC'),
  },
  {
    id: '2YOMDwAAQBAJ',
    title: 'The Midnight Library',
    author: 'Matt Haig',
    coverImageUrl: coverUrl('2YOMDwAAQBAJ'),
  },
];
