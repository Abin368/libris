import { Logger } from '@nestjs/common';

import type { GoogleBooksFetch } from './google-books.fetch.js';
import { GoogleBooksService } from './google-books.service.js';
import {
  GOOGLE_BOOKS_VOLUMES_URL,
  GoogleBooksSettings,
} from './google-books.settings.js';

const SECRET_KEY = 'test-google-books-key-do-not-log';

const settingsFor = (
  overrides: Partial<Pick<GoogleBooksSettings, 'apiKey' | 'timeoutMs'>> = {},
): GoogleBooksSettings =>
  ({
    volumesUrl: GOOGLE_BOOKS_VOLUMES_URL,
    apiKey: overrides.apiKey ?? '',
    timeoutMs: overrides.timeoutMs ?? 5000,
  }) as GoogleBooksSettings;

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const calledAsUrl = (input: unknown): URL => {
  if (input instanceof URL) {
    return input;
  }
  if (typeof input === 'string') {
    return new URL(input);
  }
  if (input && typeof input === 'object' && 'url' in input) {
    return new URL(String((input as Request).url));
  }
  throw new Error('fetch was not called with a URL');
};

describe('GoogleBooksService', () => {
  let fetchMock: ReturnType<typeof vi.fn<GoogleBooksFetch>>;
  let logErrorSpy: ReturnType<typeof vi.spyOn>;

  const serviceFor = (settings?: GoogleBooksSettings) =>
    new GoogleBooksService(
      settings ?? settingsFor(),
      fetchMock as unknown as GoogleBooksFetch,
    );

  const loggedText = () =>
    logErrorSpy.mock.calls.map((call) => JSON.stringify(call)).join('\n');

  beforeEach(() => {
    fetchMock = vi.fn();
    logErrorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('searches volumes and maps items without writing anywhere', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        totalItems: 2,
        items: [
          {
            id: 'vol-1',
            volumeInfo: {
              title: 'Book One',
              industryIdentifiers: [
                { type: 'ISBN_13', identifier: '978-1-234567-89-7' },
              ],
              imageLinks: {
                thumbnail: 'http://books.google.com/cover1',
              },
            },
          },
          { volumeInfo: { title: 'Missing id — skipped' } },
          {
            id: 'vol-2',
            volumeInfo: { title: 'Book Two', authors: ['Ada'] },
          },
        ],
      }),
    );

    const result = await serviceFor().search({
      query: 'pragmatic',
      maxResults: 10,
      startIndex: 5,
      language: 'en',
    });

    expect(result.totalItems).toBe(2);
    expect(result.books).toHaveLength(2);
    expect(result.books[0]).toMatchObject({
      providerVolumeId: 'vol-1',
      title: 'Book One',
      isbn13: '9781234567897',
      coverImageUrl: 'https://books.google.com/cover1',
    });
    expect(result.books[1]).toMatchObject({
      providerVolumeId: 'vol-2',
      authors: ['Ada'],
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [calledUrl, init] = fetchMock.mock.calls[0]!;
    const url = calledAsUrl(calledUrl);
    expect(url.origin + url.pathname).toBe(GOOGLE_BOOKS_VOLUMES_URL);
    expect(url.searchParams.get('q')).toBe('pragmatic');
    expect(url.searchParams.get('maxResults')).toBe('10');
    expect(url.searchParams.get('startIndex')).toBe('5');
    expect(url.searchParams.get('langRestrict')).toBe('en');
    expect(url.searchParams.has('key')).toBe(false);
    expect(init?.method).toBe('GET');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('appends the API key to the query without logging it', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ totalItems: 0, items: [] }));

    await serviceFor(settingsFor({ apiKey: SECRET_KEY })).search({
      query: 'nest',
    });

    const url = calledAsUrl(fetchMock.mock.calls[0]![0]);
    expect(url.searchParams.get('key')).toBe(SECRET_KEY);

    expect(loggedText()).not.toContain(SECRET_KEY);
  });

  it('caps maxResults at 40 and rejects a blank query', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ totalItems: 0, items: [] }));

    await serviceFor().search({ query: 'x', maxResults: 99 });
    const url = calledAsUrl(fetchMock.mock.calls[0]![0]);
    expect(url.searchParams.get('maxResults')).toBe('40');

    await expect(serviceFor().search({ query: '   ' })).rejects.toMatchObject({
      code: 'HTTP_CLIENT_ERROR',
    });
  });

  it('forwards orderBy=newest and printType=books on volumes.list', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ totalItems: 0, items: [] }));

    await serviceFor().search({
      query: 'subject:fiction',
      orderBy: 'newest',
      printType: 'books',
      maxResults: 12,
    });

    const url = calledAsUrl(fetchMock.mock.calls[0]![0]);
    expect(url.searchParams.get('q')).toBe('subject:fiction');
    expect(url.searchParams.get('orderBy')).toBe('newest');
    expect(url.searchParams.get('printType')).toBe('books');
    expect(url.searchParams.get('maxResults')).toBe('12');
  });

  it('gets a single volume by id', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: 'abc123',
        volumeInfo: { title: 'Solo', language: 'en' },
      }),
    );

    const book = await serviceFor().getVolume('abc123');
    expect(book).toMatchObject({
      providerVolumeId: 'abc123',
      title: 'Solo',
      language: 'en',
    });

    const url = calledAsUrl(fetchMock.mock.calls[0]![0]);
    expect(url.pathname).toBe('/books/v1/volumes/abc123');
  });

  it('maps HTTP 404 on getVolume to NOT_FOUND', async () => {
    fetchMock.mockResolvedValue(new Response('missing', { status: 404 }));

    await expect(serviceFor().getVolume('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      httpStatus: 404,
      message: 'Google Books volume not found',
    });
  });

  it('maps HTTP 4xx / 5xx to safe provider errors', async () => {
    fetchMock.mockResolvedValueOnce(new Response('nope', { status: 400 }));
    await expect(serviceFor().search({ query: 'x' })).rejects.toMatchObject({
      code: 'HTTP_CLIENT_ERROR',
      httpStatus: 400,
    });

    fetchMock.mockResolvedValueOnce(new Response('boom', { status: 503 }));
    await expect(serviceFor().search({ query: 'x' })).rejects.toMatchObject({
      code: 'HTTP_SERVER_ERROR',
      httpStatus: 503,
      message: 'Google Books is unavailable',
    });
  });

  it('maps timeouts and network failures without exposing URLs or keys', async () => {
    const timeout = new Error('Aborted');
    timeout.name = 'TimeoutError';
    fetchMock.mockRejectedValueOnce(timeout);

    await expect(
      serviceFor(settingsFor({ apiKey: SECRET_KEY })).search({ query: 'x' }),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: 'Google Books request timed out',
    });

    fetchMock.mockRejectedValueOnce(
      Object.assign(new Error('connect'), {
        cause: { code: 'ECONNREFUSED' },
      }),
    );
    await expect(serviceFor().getVolume('id')).rejects.toMatchObject({
      code: 'NETWORK',
      message: 'Google Books is unavailable',
    });

    expect(loggedText()).not.toContain(SECRET_KEY);
    expect(loggedText()).not.toContain('key=');
    expect(loggedText()).not.toContain(GOOGLE_BOOKS_VOLUMES_URL);
  });

  it('rejects invalid JSON and empty bodies with safe errors', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{not-json', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(serviceFor().search({ query: 'x' })).rejects.toMatchObject({
      code: 'INVALID_JSON',
      message: 'Google Books returned an invalid response',
    });

    fetchMock.mockResolvedValueOnce(new Response('   ', { status: 200 }));
    await expect(serviceFor().getVolume('id')).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });
  });

  it('rejects an unexpected getVolume payload without an id', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ volumeInfo: { title: 'Nope' } }));

    await expect(serviceFor().getVolume('ghost')).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });
  });
});
