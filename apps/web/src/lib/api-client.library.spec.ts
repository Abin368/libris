import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, ApiError, bindAuthTokenAccessors } from '@/lib/api-client';

describe('api library methods', () => {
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

  it('lists library entries with query params', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ items: [], total: 0, limit: 20, offset: 0 }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await api.listLibrary({ status: 'READ', limit: 5, offset: 10 });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/library?status=READ&limit=5&offset=10',
      expect.objectContaining({
        credentials: 'include',
      }),
    );
  });

  it('adds a book to the library', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'entry-1',
          bookId: 'book-1',
          status: 'WANT_TO_READ',
          currentPage: 0,
          totalPagesSnapshot: null,
          startedAt: null,
          completedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const entry = await api.addToLibrary({ bookId: 'book-1' });
    expect(entry.id).toBe('entry-1');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/library');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
  });

  it('treats 409 from saveProviderBookToLibrary as already in library', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            created: true,
            book: {
              id: 'book-1',
              provider: 'GOOGLE_BOOKS',
              providerVolumeId: 'vol-1',
              title: 'Dune',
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
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'already' }), {
          status: 409,
          headers: { 'content-type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await api.saveProviderBookToLibrary('vol-1');
    expect(result.alreadyInLibrary).toBe(true);
    expect(result.imported.book.id).toBe('book-1');
  });

  it('surfaces non-409 library failures after import', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            created: false,
            book: {
              id: 'book-1',
              provider: 'GOOGLE_BOOKS',
              providerVolumeId: 'vol-1',
              title: 'Dune',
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
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'catalog down' }), {
          status: 502,
          headers: { 'content-type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.saveProviderBookToLibrary('vol-1')).rejects.toBeInstanceOf(
      ApiError,
    );
  });
});
