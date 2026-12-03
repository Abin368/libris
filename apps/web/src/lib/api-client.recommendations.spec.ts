import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, bindAuthTokenAccessors } from '@/lib/api-client';

describe('api recommendations methods', () => {
  beforeEach(() => {
    let token: string | null = 'access-token';
    bindAuthTokenAccessors(
      () => token,
      (next) => {
        token = next;
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches personalised recommendations with query params', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [],
          total: 0,
          limit: 10,
          offset: 5,
          generatedAt: '2026-01-01T00:00:00.000Z',
          cacheHit: false,
          coldStart: true,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await api.recommendationsForMe({
      limit: 10,
      offset: 5,
      genre: 'fantasy',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/recommendations/for-me?limit=10&offset=5&genre=fantasy',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.any(Headers),
      }),
    );
  });

  it('fetches similar recommendations for a book', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [],
          total: 0,
          limit: 8,
          offset: 0,
          generatedAt: '2026-01-01T00:00:00.000Z',
          cacheHit: true,
          coldStart: false,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await api.recommendationsSimilar('550e8400-e29b-41d4-a716-446655440000', {
      limit: 8,
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/recommendations/similar/550e8400-e29b-41d4-a716-446655440000?limit=8',
    );
  });

  it('posts refresh recommendations', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
          generatedAt: '2026-01-01T00:00:00.000Z',
          cacheHit: false,
          coldStart: false,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await api.refreshRecommendations();

    expect(fetchMock.mock.calls[0][0]).toBe('/api/recommendations/refresh');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
  });

  it('patches profile preferred genres', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'user-1',
          displayName: null,
          bio: null,
          avatarUrl: null,
          preferredGenres: ['fantasy'],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await api.updateProfile({ preferredGenres: ['fantasy'] });

    expect(fetchMock.mock.calls[0][0]).toBe('/api/users/me');
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH');
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      preferredGenres: ['fantasy'],
    });
  });
});