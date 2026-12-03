import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  READING_SERVICE_FETCH,
  type ReadingServiceFetch,
} from './reading-service.fetch.js';
import { ReadingServiceSettings } from './reading-service.settings.js';

export type ReadingStatus = 'WANT_TO_READ' | 'CURRENTLY_READING' | 'READ';

export interface LibraryEntrySummary {
  bookId: string;
  status: ReadingStatus;
  updatedAt: string;
}

const PAGE_LIMIT = 100;
const MAX_ENTRIES = 500;

@Injectable()
export class ReadingServiceClient {
  private readonly logger = new Logger(ReadingServiceClient.name);

  constructor(
    @Inject(ReadingServiceSettings)
    private readonly settings: ReadingServiceSettings,
    @Inject(READING_SERVICE_FETCH) private readonly fetchFn: ReadingServiceFetch,
  ) {}

  async listAllLibraryEntries(
    authorization: string,
    status?: ReadingStatus,
  ): Promise<LibraryEntrySummary[]> {
    const items: LibraryEntrySummary[] = [];
    let offset = 0;

    while (items.length < MAX_ENTRIES) {
      const page = await this.fetchPage(authorization, offset, status);
      if (page === null) {
        break;
      }
      items.push(...page);
      if (page.length < PAGE_LIMIT) {
        break;
      }
      offset += PAGE_LIMIT;
    }

    return items.slice(0, MAX_ENTRIES);
  }

  private async fetchPage(
    authorization: string,
    offset: number,
    status?: ReadingStatus,
  ): Promise<LibraryEntrySummary[] | null> {
    const params = new URLSearchParams({
      limit: String(PAGE_LIMIT),
      offset: String(offset),
    });
    if (status) {
      params.set('status', status);
    }
    const url = `${this.settings.baseUrl}/library?${params.toString()}`;

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          authorization,
          accept: 'application/json',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(this.settings.timeoutMs),
      });
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      this.logger.warn(
        `GET /library upstream ${isTimeout ? 'timed out' : 'failed'}`,
      );
      return null;
    }

    if (!response.ok) {
      this.logger.warn(`GET /library upstream returned ${response.status}`);
      return null;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      this.logger.warn('GET /library returned invalid JSON');
      return null;
    }

    return this.parseList(payload);
  }

  private parseList(payload: unknown): LibraryEntrySummary[] {
    if (typeof payload !== 'object' || payload === null) {
      return [];
    }
    const itemsRaw = (payload as { items?: unknown }).items;
    if (!Array.isArray(itemsRaw)) {
      return [];
    }

    const results: LibraryEntrySummary[] = [];
    for (const item of itemsRaw) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const record = item as Record<string, unknown>;
      if (typeof record.bookId !== 'string') {
        continue;
      }
      const status = record.status;
      if (
        status !== 'WANT_TO_READ' &&
        status !== 'CURRENTLY_READING' &&
        status !== 'READ'
      ) {
        continue;
      }
      const updatedAt =
        typeof record.updatedAt === 'string' ? record.updatedAt : '';
      results.push({ bookId: record.bookId, status, updatedAt });
    }
    return results;
  }
}