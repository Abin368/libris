import { Inject, Injectable, Logger } from '@nestjs/common';

import { normalizeGenreIds } from '../engine/genres.js';
import {
  USER_SERVICE_FETCH,
  type UserServiceFetch,
} from './user-service.fetch.js';
import { UserServiceSettings } from './user-service.settings.js';

export interface MeProfile {
  id: string;
  displayName: string;
  preferredGenres: string[];
}

@Injectable()
export class UserServiceClient {
  private readonly logger = new Logger(UserServiceClient.name);

  constructor(
    @Inject(UserServiceSettings) private readonly settings: UserServiceSettings,
    @Inject(USER_SERVICE_FETCH) private readonly fetchFn: UserServiceFetch,
  ) {}

  async getMeProfile(authorization: string): Promise<MeProfile | null> {
    const url = `${this.settings.baseUrl}/profiles/me`;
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
        `GET /profiles/me upstream ${isTimeout ? 'timed out' : 'failed'}`,
      );
      return null;
    }

    if (!response.ok) {
      this.logger.warn(`GET /profiles/me upstream returned ${response.status}`);
      return null;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      this.logger.warn('GET /profiles/me returned invalid JSON');
      return null;
    }

    return this.parseMe(payload);
  }

  private parseMe(payload: unknown): MeProfile | null {
    if (typeof payload !== 'object' || payload === null) {
      return null;
    }
    const record = payload as Record<string, unknown>;
    if (typeof record.id !== 'string') {
      return null;
    }
    const displayName =
      typeof record.displayName === 'string' && record.displayName.trim().length
        ? record.displayName
        : 'Libris reader';

    const genresRaw = record.preferredGenres;
    const preferredGenres: string[] = [];
    if (Array.isArray(genresRaw)) {
      for (const g of genresRaw) {
        if (typeof g === 'string') {
          preferredGenres.push(g);
        }
      }
    }

    return {
      id: record.id,
      displayName,
      preferredGenres: normalizeGenreIds(preferredGenres),
    };
  }
}