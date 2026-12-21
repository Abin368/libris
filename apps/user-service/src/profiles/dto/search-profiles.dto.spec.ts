import { searchProfilesQuerySchema } from './search-profiles.dto.js';

describe('searchProfilesQuerySchema', () => {
  it('requires at least two trimmed characters', () => {
    expect(() => searchProfilesQuerySchema.parse({ q: ' a ' })).toThrow();
    expect(searchProfilesQuerySchema.parse({ q: '  ab ' }).q).toBe('ab');
  });

  it('defaults pagination', () => {
    expect(searchProfilesQuerySchema.parse({ q: 're' })).toEqual({
      q: 're',
      limit: 20,
      offset: 0,
    });
  });

  it('rejects a limit above 50', () => {
    expect(() =>
      searchProfilesQuerySchema.parse({ q: 're', limit: 51 }),
    ).toThrow();
  });
});
