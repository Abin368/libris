import { rankRecommendations } from './rank-recommendations.js';
import type { CandidateBook, UserSignals } from './types.js';

function signals(): UserSignals {
  return {
    preferredGenres: ['fantasy'],
    affinityGenres: [],
    positiveAuthors: [],
    majorityLanguage: null,
    highRatedCategories: [],
    lowRatedCategories: [],
    readingListMeta: [],
    completedMeta: [],
    libraryBookIds: new Set(['lib-book-1']),
    libraryVolumeIds: new Set(['vol-owned']),
    libraryTitleAuthorKeys: new Set(['owned title::author a']),
  };
}

const books: CandidateBook[] = [
  {
    id: 'vol-high',
    bookId: null,
    provider: 'google-books',
    providerVolumeId: 'vol-high',
    title: 'High Score',
    authors: ['A'],
    categories: ['Fantasy'],
    coverImageUrl: null,
    language: 'en',
    popularityScore: 0.9,
    popularityRatingCount: 10,
  },
  {
    id: 'vol-low',
    bookId: null,
    provider: 'google-books',
    providerVolumeId: 'vol-low',
    title: 'Low Score',
    authors: ['B'],
    categories: ['History'],
    coverImageUrl: null,
    language: 'en',
    popularityScore: 0.1,
    popularityRatingCount: 10,
  },
  {
    id: 'vol-owned',
    bookId: null,
    provider: 'google-books',
    providerVolumeId: 'vol-owned',
    title: 'Owned',
    authors: ['C'],
    categories: ['Fantasy'],
    coverImageUrl: null,
    language: 'en',
  },
];

describe('rankRecommendations', () => {
  it('excludes library volumes when configured', () => {
    const { items, total } = rankRecommendations(
      books,
      signals(),
      { section: 'personalized' },
      { limit: 10, offset: 0, excludeLibrary: true },
    );
    expect(total).toBe(2);
    expect(items.some((i) => i.providerVolumeId === 'vol-owned')).toBe(false);
  });

  it('sorts by score desc then book id asc', () => {
    const tieBooks: CandidateBook[] = [
      { ...books[1], id: 'vol-z', providerVolumeId: 'vol-z', bookId: 'bbbb' },
      { ...books[1], id: 'vol-a', providerVolumeId: 'vol-a', bookId: 'aaaa' },
    ];
    const { items } = rankRecommendations(
      tieBooks,
      signals(),
      { section: 'discover' },
      { limit: 10, offset: 0, excludeLibrary: false },
    );
    expect(items[0].id.localeCompare(items[1].id)).toBeLessThanOrEqual(0);
  });

  it('dedupes provider volume ids', () => {
    const duped = [...books, { ...books[0] }];
    const { total } = rankRecommendations(
      duped,
      signals(),
      { section: 'discover' },
      { limit: 50, offset: 0, excludeLibrary: false },
    );
    expect(total).toBe(3);
  });

  it('paginates with offset and limit', () => {
    const { items, total } = rankRecommendations(
      books,
      signals(),
      { section: 'discover' },
      { limit: 1, offset: 1, excludeLibrary: true },
    );
    expect(total).toBe(2);
    expect(items).toHaveLength(1);
  });
});