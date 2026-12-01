import {
  mapGoogleVolume,
  mapGoogleVolumeOrThrow,
  normalizeIsbn,
  preferHttpsCoverUrl,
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
      preferHttpsCoverUrl('http://books.google.com/books/content?id=abc&edge=curl'),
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
        'https://books.google.com/books/content?id=zyTCAgAAQBAJ&printsec=frontcover&img=1',
      isbn10: '0135957052',
      isbn13: '9780135957059',
    });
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
