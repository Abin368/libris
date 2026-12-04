import { Inject, Injectable, Logger } from '@nestjs/common';

import { GoogleBooksError } from './google-books.errors.js';
import {
  GOOGLE_BOOKS_FETCH,
  type GoogleBooksFetch,
} from './google-books.fetch.js';
import {
  mapGoogleVolume,
  mapGoogleVolumeOrThrow,
} from './google-books.mapper.js';
import { GoogleBooksSettings } from './google-books.settings.js';
import type {
  GoogleBooksSearchParams,
  GoogleBooksSearchResult,
  GoogleBooksVolume,
  GoogleBooksVolumesListResponse,
  NormalizedGoogleBook,
} from './google-books.types.js';

/** Google Books allows at most 40 items per volumes.list call. */
const MAX_RESULTS_CAP = 40;

/**
 * Outbound Google Books client. Search and getVolume only call the provider;
 * they never touch Prisma or book_db.
 */
@Injectable()
export class GoogleBooksService {
  private readonly logger = new Logger(GoogleBooksService.name);

  constructor(
    @Inject(GoogleBooksSettings) private readonly settings: GoogleBooksSettings,
    @Inject(GOOGLE_BOOKS_FETCH) private readonly fetchFn: GoogleBooksFetch,
  ) {}

  /**
   * Searches the Google Books volumes collection. Does not persist results.
   */
  async search(
    params: GoogleBooksSearchParams,
  ): Promise<GoogleBooksSearchResult> {
    const query = params.query.trim();
    if (!query) {
      throw new GoogleBooksError('HTTP_CLIENT_ERROR');
    }

    const url = this.buildVolumesUrl((search) => {
      search.set('q', query);
      if (params.maxResults !== undefined) {
        search.set(
          'maxResults',
          String(clampInt(params.maxResults, 1, MAX_RESULTS_CAP)),
        );
      }
      if (params.startIndex !== undefined) {
        search.set('startIndex', String(Math.max(0, Math.trunc(params.startIndex))));
      }
      if (params.language !== undefined) {
        const language = params.language.trim();
        if (language) {
          search.set('langRestrict', language);
        }
      }
      if (params.orderBy === 'newest' || params.orderBy === 'relevance') {
        search.set('orderBy', params.orderBy);
      }
      if (
        params.printType === 'books' ||
        params.printType === 'magazines' ||
        params.printType === 'all'
      ) {
        search.set('printType', params.printType);
      }
    });

    const payload = await this.requestJson<GoogleBooksVolumesListResponse>(
      url,
      'list',
    );

    const totalItems =
      typeof payload.totalItems === 'number' &&
      Number.isFinite(payload.totalItems)
        ? Math.max(0, Math.trunc(payload.totalItems))
        : 0;

    const books: NormalizedGoogleBook[] = [];
    if (Array.isArray(payload.items)) {
      for (const item of payload.items) {
        const mapped = mapGoogleVolume(item);
        if (mapped) {
          books.push(mapped);
        }
      }
    }

    return { totalItems, books };
  }

  /**
   * Loads a single volume by Google Books volume id. Does not persist.
   */
  async getVolume(volumeId: string): Promise<NormalizedGoogleBook> {
    const id = volumeId.trim();
    if (!id) {
      throw new GoogleBooksError('HTTP_CLIENT_ERROR');
    }

    // Path segment only; query holds the optional API key.
    const url = this.buildVolumeUrl(id);
    const payload = await this.requestJson<GoogleBooksVolume>(url, 'get', {
      notFoundAsError: true,
    });
    return mapGoogleVolumeOrThrow(payload);
  }

  private buildVolumesUrl(configure: (search: URLSearchParams) => void): URL {
    const url = new URL(this.settings.volumesUrl);
    configure(url.searchParams);
    this.appendApiKey(url);
    return url;
  }

  private buildVolumeUrl(volumeId: string): URL {
    // Encode each path segment so ids with reserved characters stay one segment.
    const url = new URL(
      `${this.settings.volumesUrl}/${encodeURIComponent(volumeId)}`,
    );
    this.appendApiKey(url);
    return url;
  }

  private appendApiKey(url: URL): void {
    if (this.settings.apiKey) {
      url.searchParams.set('key', this.settings.apiKey);
    }
  }

  private async requestJson<T>(
    url: URL,
    operation: 'list' | 'get',
    options: { notFoundAsError?: boolean } = {},
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(this.settings.timeoutMs),
      });
    } catch (error) {
      throw this.toProviderError(error, operation);
    }

    if (!response.ok) {
      this.logHttpFailure(operation, response.status);
      if (options.notFoundAsError && response.status === 404) {
        throw new GoogleBooksError('NOT_FOUND', 404);
      }
      if (response.status >= 400 && response.status < 500) {
        throw new GoogleBooksError('HTTP_CLIENT_ERROR', response.status);
      }
      throw new GoogleBooksError('HTTP_SERVER_ERROR', response.status);
    }

    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      throw this.toProviderError(error, operation);
    }

    if (!text.trim()) {
      // An empty 200 body is not a usable volumes payload.
      throw new GoogleBooksError('UNEXPECTED_RESPONSE', response.status);
    }

    try {
      return JSON.parse(text) as T;
    } catch {
      this.logger.error(`Google Books ${operation} returned invalid JSON`);
      throw new GoogleBooksError('INVALID_JSON', response.status);
    }
  }

  private toProviderError(
    error: unknown,
    operation: 'list' | 'get',
  ): GoogleBooksError {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
    // Log only the operation and failure class — never the URL (may contain key).
    this.logger.error(
      `Google Books ${operation} ${isTimeout ? 'timed out' : 'failed'}${
        typeof cause?.code === 'string' ? ` (${cause.code})` : ''
      }`,
    );
    return isTimeout
      ? new GoogleBooksError('TIMEOUT')
      : new GoogleBooksError('NETWORK');
  }

  private logHttpFailure(operation: 'list' | 'get', status: number): void {
    this.logger.error(`Google Books ${operation} HTTP ${status}`);
  }
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.trunc(value)));
}
