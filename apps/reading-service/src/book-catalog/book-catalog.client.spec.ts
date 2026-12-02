import { describe, expect, it, vi } from 'vitest';

import { BookCatalogClient, normalizePageCount } from './book-catalog.client.js';
import { BookCatalogError } from './book-catalog.errors.js';
import type { BookCatalogSettings } from './book-catalog.settings.js';

const bookId = '11111111-1111-7111-8111-111111111111';

function settings(): BookCatalogSettings {
  return {
    baseUrl: 'http://catalog.test',
    timeoutMs: 1000,
  } as BookCatalogSettings;
}

describe('normalizePageCount', () => {
  it('accepts positive integers and rejects invalid values', () => {
    expect(normalizePageCount(320)).toBe(320);
    expect(normalizePageCount(12.9)).toBe(12);
    expect(normalizePageCount(0)).toBeNull();
    expect(normalizePageCount(-1)).toBeNull();
    expect(normalizePageCount('320')).toBeNull();
    expect(normalizePageCount(null)).toBeNull();
  });
});

describe('BookCatalogClient', () => {
  it('returns a catalog summary on 200', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: bookId, pageCount: 250 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const client = new BookCatalogClient(settings(), fetchFn);

    await expect(
      client.getBookById(bookId, 'Bearer token'),
    ).resolves.toEqual({ id: bookId, pageCount: 250 });

    expect(fetchFn).toHaveBeenCalledWith(
      `http://catalog.test/books/${bookId}`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          authorization: 'Bearer token',
        }),
      }),
    );
  });

  it('maps 404 to NOT_FOUND', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));
    const client = new BookCatalogClient(settings(), fetchFn);

    await expect(
      client.getBookById(bookId, 'Bearer token'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' } satisfies Partial<BookCatalogError>);
  });

  it('maps timeout to TIMEOUT', async () => {
    const timeout = Object.assign(new Error('aborted'), { name: 'TimeoutError' });
    const fetchFn = vi.fn().mockRejectedValue(timeout);
    const client = new BookCatalogClient(settings(), fetchFn);

    await expect(
      client.getBookById(bookId, 'Bearer token'),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('maps 5xx to UPSTREAM_UNAVAILABLE', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 503 }));
    const client = new BookCatalogClient(settings(), fetchFn);

    await expect(
      client.getBookById(bookId, 'Bearer token'),
    ).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });

  it('rejects mismatched catalog ids', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'other', pageCount: 10 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const client = new BookCatalogClient(settings(), fetchFn);

    await expect(
      client.getBookById(bookId, 'Bearer token'),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});
