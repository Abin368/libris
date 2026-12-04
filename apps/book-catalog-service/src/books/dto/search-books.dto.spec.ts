import { searchBooksQuerySchema } from './search-books.dto.js';

describe('searchBooksQuerySchema', () => {
  it('applies defaults for maxResults and startIndex', () => {
    const parsed = searchBooksQuerySchema.parse({ q: 'dune' });
    expect(parsed).toEqual({
      q: 'dune',
      maxResults: 20,
      startIndex: 0,
    });
  });

  it('coerces numeric query strings and accepts language', () => {
    const parsed = searchBooksQuerySchema.parse({
      q: '  hobbit ',
      maxResults: '10',
      startIndex: '5',
      language: 'en',
    });
    expect(parsed).toEqual({
      q: 'hobbit',
      maxResults: 10,
      startIndex: 5,
      language: 'en',
    });
  });

  it('accepts orderBy newest and relevance', () => {
    expect(
      searchBooksQuerySchema.parse({ q: 'subject:fiction', orderBy: 'newest' }),
    ).toMatchObject({ orderBy: 'newest' });
    expect(
      searchBooksQuerySchema.parse({
        q: 'subject:fiction',
        orderBy: 'relevance',
      }),
    ).toMatchObject({ orderBy: 'relevance' });
  });

  it('rejects a blank query', () => {
    expect(() => searchBooksQuerySchema.parse({ q: '   ' })).toThrow();
  });

  it('rejects maxResults above the Google Books cap', () => {
    expect(() =>
      searchBooksQuerySchema.parse({ q: 'dune', maxResults: '41' }),
    ).toThrow();
  });

  it('rejects unknown orderBy values and unknown query keys', () => {
    expect(() =>
      searchBooksQuerySchema.parse({ q: 'dune', orderBy: 'popularity' }),
    ).toThrow();
    expect(() =>
      searchBooksQuerySchema.parse({ q: 'dune', printType: 'books' }),
    ).toThrow();
  });
});
