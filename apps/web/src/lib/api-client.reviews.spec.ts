import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, bindAuthTokenAccessors } from '@/lib/api-client';

describe('api review methods', () => {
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

  it('lists book reviews with pagination query params', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          averageRating: 4.5,
          ratingCount: 2,
          reviewCount: 1,
          items: [],
          total: 0,
          limit: 10,
          offset: 5,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await api.listBookReviews('book-1', { limit: 10, offset: 5 });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/reviews/books/book-1?limit=10&offset=5',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('creates, updates and deletes reviews', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'review-1',
            userId: 'user-1',
            bookId: 'book-1',
            rating: 5,
            reviewText: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          }),
          { status: 201, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'review-1',
            userId: 'user-1',
            bookId: 'book-1',
            rating: 4,
            reviewText: 'Nice',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-02T00:00:00.000Z',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await api.createReview({ bookId: 'book-1', rating: 5 });
    await api.updateReview('review-1', { rating: 4, reviewText: 'Nice' });
    await api.deleteReview('review-1');

    expect(fetchMock.mock.calls[0][0]).toBe('/api/reviews');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/reviews/review-1');
    expect(fetchMock.mock.calls[1][1].method).toBe('PATCH');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/reviews/review-1');
    expect(fetchMock.mock.calls[2][1].method).toBe('DELETE');
  });

  it('fetches my review and summary', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('null', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            averageRating: null,
            ratingCount: 0,
            reviewCount: 0,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.myReview('book-1')).resolves.toBeNull();
    await api.bookReviewSummary('book-1');

    expect(fetchMock.mock.calls[0][0]).toBe('/api/reviews/me?bookId=book-1');
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/reviews/books/book-1/summary',
    );
  });
});
