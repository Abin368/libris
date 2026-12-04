import {
  mapGoogleVolume,
  mapGoogleVolumeOrThrow,
  normalizeIsbn,
  preferHttpsCoverUrl,
  upgradeGoogleBooksCoverZoom,
} from './google-books.mapper.js';
import { GoogleBooksError } from './google-books.errors.js';

describe('normalizeIsbn', () => {
  it('removes spaces and hyphens', () => {
    expect(normalizeIsbn('978-0-13-468599-1')).toBe('9780134685991');
    expect(normalizeIsbn('0 306 40615 2')).toBe('0306406152');
  });

  it('leaves other characters unchanged (validation belongs to import)', () => {
    expect(normalizeIsbn('030640615X')).toBe('030640615X');
  });
});

describe('preferHttpsCoverUrl', () => {
  it('upgrades http cover URLs to https', () => {
    expect(
      preferHttpsCoverUrl(
        'http://books.google.com/books/content?id=abc&edge=curl',
      ),
    ).toBe('https://books.google.com/books/content?id=abc&edge=curl');
  });

  it('keeps https URLs', () => {
    expect(preferHttpsCoverUrl('https://books.google.com/cover.jpg')).toBe(
      'https://books.google.com/cover.jpg',
    );
  });

  it('returns null for empty, invalid or non-http(s) URLs', () => {
    expect(preferHttpsCoverUrl(undefined)).toBeNull();
    expect(preferHttpsCoverUrl('')).toBeNull();
    expect(preferHttpsCoverUrl('   ')).toBeNull();
    expect(preferHttpsCoverUrl('not a url')).toBeNull();
    expect(preferHttpsCoverUrl('ftp://books.google.com/cover.jpg')).toBeNull();
  });
});

describe('upgradeGoogleBooksCoverZoom', () => {
  const coverBase =
    'https://books.google.com/books/content?id=zyTCAgAAQBAJ&printsec=frontcover&img=1&source=gbs_api';

  it('upgrades zoom=1 to zoom=2 and strips edge=curl', () => {
    expect(
      upgradeGoogleBooksCoverZoom(
        'https://books.google.com/books/content?id=zyTCAgAAQBAJ&printsec=frontcover&img=1&edge=curl&source=gbs_api&zoom=1',
      ),
    ).toBe(`${coverBase}&zoom=2`);
  });

  it('normalizes zoom=5 up to zoom=2 and strips edge=curl', () => {
    expect(
      upgradeGoogleBooksCoverZoom(
        'https://books.google.com/books/content?id=zyTCAgAAQBAJ&printsec=frontcover&img=1&edge=curl&source=gbs_api&zoom=5',
      ),
    ).toBe(`${coverBase}&zoom=2`);
  });

  it('sets zoom=2 when zoom is missing on a recognized cover URL', () => {
    expect(
      upgradeGoogleBooksCoverZoom(
        'https://books.google.com/books/content?id=zyTCAgAAQBAJ&printsec=frontcover&img=1',
      ),
    ).toBe(
      'https://books.google.com/books/content?id=zyTCAgAAQBAJ&printsec=frontcover&img=1&zoom=2',
    );
  });

  it('preserves existing zoom values 2, 3, 4 and 6 while stripping edge', () => {
    for (const zoom of ['2', '3', '4', '6'] as const) {
      expect(
        upgradeGoogleBooksCoverZoom(
          `https://books.google.com/books/content?id=zyTCAgAAQBAJ&printsec=frontcover&img=1&edge=curl&source=gbs_api&zoom=${zoom}`,
        ),
      ).toBe(`${coverBase}&zoom=${zoom}`);
    }
  });

  it('preserves larger zoom=0 without downgrading', () => {
    const url = `${coverBase}&zoom=0`;
    expect(upgradeGoogleBooksCoverZoom(url)).toBe(url);
  });

  it('does not rewrite unrelated image hosts', () => {
    const openLibrary =
      'https://covers.openlibrary.org/b/id/12345-L.jpg?zoom=1';
    expect(upgradeGoogleBooksCoverZoom(openLibrary)).toBe(openLibrary);
  });

  it('does not rewrite plain Google Books paths that are not cover endpoints', () => {
    const plain = 'https://books.google.com/cover1';
    expect(upgradeGoogleBooksCoverZoom(plain)).toBe(plain);
  });
});

describe('mapGoogleVolume', () => {
  const fullVolume = {
    id: 'zyTCAgAAQBAJ',
    volumeInfo: {
      title: 'The Pragmatic Programmer',
      authors: ['David Thomas', 'Andrew Hunt'],
      description: 'A classic.',
      publisher: 'Addison-Wesley',
      publishedDate: '2019-09-13',
      pageCount: 352,
      categories: ['Computers'],
      language: 'en',
      imageLinks: {
        thumbnail:
          'http://books.google.com/books/content?id=zyTCAgAAQBAJ&printsec=frontcover&img=1',
      },
      industryIdentifiers: [
        { type: 'ISBN_10', identifier: '0-13-595705-2' },
        { type: 'ISBN_13', identifier: '978 0135957059' },
      ],
    },
  };

  it('maps a complete volume into the normalized shape', () => {
    expect(mapGoogleVolume(fullVolume)).toEqual({
      providerVolumeId: 'zyTCAgAAQBAJ',
      title: 'The Pragmatic Programmer',
      authors: ['David Thomas', 'Andrew Hunt'],
      description: 'A classic.',
      publisher: 'Addison-Wesley',
      publishedDate: '2019-09-13',
      pageCount: 352,
      categories: ['Computers'],
      language: 'en',
      coverImageUrl:
        'https://books.google.com/books/content?id=zyTCAgAAQBAJ&printsec=frontcover&img=1&zoom=2',
      isbn10: '0135957052',
      isbn13: '9780135957059',
      averageRating: null,
      ratingsCount: null,
    });
  });

  it('maps averageRating and ratingsCount when Google supplies them', () => {
    expect(
      mapGoogleVolume({
        id: 'rated',
        volumeInfo: {
          title: 'Rated',
          averageRating: 4.55,
          ratingsCount: 321,
        },
      }),
    ).toMatchObject({
      averageRating: 4.6,
      ratingsCount: 321,
    });
  });

  it('drops invalid rating metadata instead of fabricating values', () => {
    expect(
      mapGoogleVolume({
        id: 'bad-ratings',
        volumeInfo: {
          title: 'Bad',
          averageRating: 9,
          ratingsCount: -3,
        },
      }),
    ).toMatchObject({
      averageRating: null,
      ratingsCount: null,
    });
  });

  it('upgrades http thumbnail zoom=1 to https zoom=2 and strips edge=curl', () => {
    expect(
      mapGoogleVolume({
        id: 'vol-zoom',
        volumeInfo: {
          title: 'Zoom Book',
          imageLinks: {
            thumbnail:
              'http://books.google.com/books/content?id=vol-zoom&printsec=frontcover&img=1&zoom=1&edge=curl',
          },
        },
      })?.coverImageUrl,
    ).toBe(
      'https://books.google.com/books/content?id=vol-zoom&printsec=frontcover&img=1&zoom=2',
    );
  });

  it('prefers extraLarge over smaller imageLinks fields', () => {
    expect(
      mapGoogleVolume({
        id: 'vol-pref',
        volumeInfo: {
          title: 'Preference Book',
          imageLinks: {
            smallThumbnail:
              'https://books.google.com/books/content?id=vol-pref&printsec=frontcover&img=1&zoom=5',
            thumbnail:
              'https://books.google.com/books/content?id=vol-pref&printsec=frontcover&img=1&zoom=1',
            small:
              'https://books.google.com/books/content?id=vol-pref&printsec=frontcover&img=1&zoom=2',
            medium:
              'https://books.google.com/books/content?id=vol-pref&printsec=frontcover&img=1&zoom=3',
            large:
              'https://books.google.com/books/content?id=vol-pref&printsec=frontcover&img=1&zoom=4',
            extraLarge:
              'https://books.google.com/books/content?id=vol-pref&printsec=frontcover&img=1&zoom=6',
          },
        },
      })?.coverImageUrl,
    ).toBe(
      'https://books.google.com/books/content?id=vol-pref&printsec=frontcover&img=1&zoom=6',
    );
  });

  it('leaves non-Google cover hosts unchanged after https preference', () => {
    expect(
      mapGoogleVolume({
        id: 'vol-other',
        volumeInfo: {
          title: 'Other Host',
          imageLinks: {
            thumbnail: 'http://cdn.example.com/covers/book.jpg?zoom=1',
          },
        },
      })?.coverImageUrl,
    ).toBe('https://cdn.example.com/covers/book.jpg?zoom=1');
  });

  it('handles missing volumeInfo and nullable fields safely', () => {
    expect(mapGoogleVolume({ id: 'only-id' })).toEqual({
      providerVolumeId: 'only-id',
      title: '',
      authors: [],
      description: null,
      publisher: null,
      publishedDate: null,
      pageCount: null,
      categories: [],
      language: null,
      coverImageUrl: null,
      isbn10: null,
      isbn13: null,
      averageRating: null,
      ratingsCount: null,
    });
  });

  it('ignores non-string authors/categories and invalid page counts', () => {
    expect(
      mapGoogleVolume({
        id: 'x',
        volumeInfo: {
          title: 'T',
          authors: ['A', 1, null, 'B'] as unknown as string[],
          categories: 'Fiction' as unknown as string[],
          pageCount: -3,
        },
      }),
    ).toMatchObject({
      authors: ['A', 'B'],
      categories: [],
      pageCount: null,
    });
  });

  it('returns null when the volume id is missing', () => {
    expect(mapGoogleVolume({ volumeInfo: { title: 'No id' } })).toBeNull();
    expect(mapGoogleVolume(undefined)).toBeNull();
    expect(mapGoogleVolume(null)).toBeNull();
  });
});

describe('mapGoogleVolumeOrThrow', () => {
  it('throws a safe GoogleBooksError when mapping fails', () => {
    expect(() => mapGoogleVolumeOrThrow({})).toThrow(GoogleBooksError);
    try {
      mapGoogleVolumeOrThrow({});
    } catch (error) {
      expect(error).toMatchObject({
        code: 'UNEXPECTED_RESPONSE',
        message: 'Google Books returned an unexpected response',
      });
    }
  });
});
