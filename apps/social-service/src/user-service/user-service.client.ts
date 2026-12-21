import { Inject, Injectable, Logger } from '@nestjs/common';

import { UserServiceError } from './user-service.errors.js';
import {
  USER_SERVICE_FETCH,
  type UserServiceFetch,
} from './user-service.fetch.js';
import { UserServiceSettings } from './user-service.settings.js';

export interface PublicUserProfile {
  id: string;
  librisId?: string;
  displayName: string;
  avatarUrl: string | null;
  bio?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

const BATCH_CHUNK_SIZE = 50;

@Injectable()
export class UserServiceClient {
  private readonly logger = new Logger(UserServiceClient.name);

  constructor(
    @Inject(UserServiceSettings) private readonly settings: UserServiceSettings,
    @Inject(USER_SERVICE_FETCH) private readonly fetchFn: UserServiceFetch,
  ) {}

  async getProfile(
    userId: string,
    authorization: string,
  ): Promise<PublicUserProfile> {
    const url = `${this.settings.baseUrl}/profiles/${encodeURIComponent(userId)}`;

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
      this.logger.error(
        `GET /profiles/:id upstream ${isTimeout ? 'timed out' : 'failed'}`,
      );
      throw new UserServiceError(
        isTimeout ? 'TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
      );
    }

    if (response.status === 404) {
      throw new UserServiceError('NOT_FOUND');
    }

    if (!response.ok) {
      this.logger.error(`GET /profiles/:id upstream returned ${response.status}`);
      throw new UserServiceError('UPSTREAM_UNAVAILABLE');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new UserServiceError('INVALID_RESPONSE');
    }

    return this.parseProfile(payload, userId);
  }

  async getProfileByLibrisId(
    librisId: string,
    authorization: string,
  ): Promise<PublicUserProfile> {
    const url = `${this.settings.baseUrl}/profiles/by-libris-id/${encodeURIComponent(librisId)}`;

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
      this.logger.error(
        `GET /profiles/by-libris-id upstream ${isTimeout ? 'timed out' : 'failed'}`,
      );
      throw new UserServiceError(
        isTimeout ? 'TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
      );
    }

    if (response.status === 404) {
      throw new UserServiceError('NOT_FOUND');
    }

    if (!response.ok) {
      this.logger.error(
        `GET /profiles/by-libris-id upstream returned ${response.status}`,
      );
      throw new UserServiceError('UPSTREAM_UNAVAILABLE');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new UserServiceError('INVALID_RESPONSE');
    }

    if (typeof payload !== 'object' || payload === null) {
      throw new UserServiceError('INVALID_RESPONSE');
    }
    const record = payload as Record<string, unknown>;
    if (typeof record.id !== 'string') {
      throw new UserServiceError('INVALID_RESPONSE');
    }
    return this.toPublicProfile(record);
  }

  async searchProfiles(
    query: { q: string; limit: number; offset: number },
    authorization: string,
  ): Promise<{
    items: PublicUserProfile[];
    total: number;
    limit: number;
    offset: number;
  }> {
    const params = new URLSearchParams({
      q: query.q,
      limit: String(query.limit),
      offset: String(query.offset),
    });
    const url = `${this.settings.baseUrl}/profiles/search?${params.toString()}`;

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
      this.logger.error(
        `GET /profiles/search upstream ${isTimeout ? 'timed out' : 'failed'}`,
      );
      throw new UserServiceError(
        isTimeout ? 'TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
      );
    }

    if (!response.ok) {
      this.logger.error(
        `GET /profiles/search upstream returned ${response.status}`,
      );
      throw new UserServiceError('UPSTREAM_UNAVAILABLE');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new UserServiceError('INVALID_RESPONSE');
    }

    if (typeof payload !== 'object' || payload === null) {
      throw new UserServiceError('INVALID_RESPONSE');
    }
    const record = payload as Record<string, unknown>;
    const items = this.parseBatch(record);
    const total = typeof record.total === 'number' ? record.total : items.length;
    const limit =
      typeof record.limit === 'number' ? record.limit : query.limit;
    const offset =
      typeof record.offset === 'number' ? record.offset : query.offset;
    return { items, total, limit, offset };
  }

  async getProfilesBatch(
    ids: readonly string[],
    authorization: string,
  ): Promise<Map<string, PublicUserProfile>> {
    const unique = [...new Set(ids)];
    const result = new Map<string, PublicUserProfile>();

    for (let i = 0; i < unique.length; i += BATCH_CHUNK_SIZE) {
      const chunk = unique.slice(i, i + BATCH_CHUNK_SIZE);
      const url = `${this.settings.baseUrl}/profiles/batch`;
      let response: Response;
      try {
        response = await this.fetchFn(url, {
          method: 'POST',
          headers: {
            authorization,
            accept: 'application/json',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ ids: chunk }),
          redirect: 'manual',
          signal: AbortSignal.timeout(this.settings.timeoutMs),
        });
      } catch (error) {
        const isTimeout =
          error instanceof Error && error.name === 'TimeoutError';
        this.logger.error(
          `POST /profiles/batch upstream ${isTimeout ? 'timed out' : 'failed'}`,
        );
        throw new UserServiceError(
          isTimeout ? 'TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
        );
      }

      if (!response.ok) {
        this.logger.error(
          `POST /profiles/batch upstream returned ${response.status}`,
        );
        throw new UserServiceError('UPSTREAM_UNAVAILABLE');
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new UserServiceError('INVALID_RESPONSE');
      }

      const profiles = this.parseBatch(payload);
      for (const profile of profiles) {
        result.set(profile.id, profile);
      }
    }

    return result;
  }

  private parseProfile(payload: unknown, expectedId: string): PublicUserProfile {
    if (typeof payload !== 'object' || payload === null) {
      throw new UserServiceError('INVALID_RESPONSE');
    }
    const record = payload as Record<string, unknown>;
    if (typeof record.id !== 'string' || record.id !== expectedId) {
      throw new UserServiceError('INVALID_RESPONSE');
    }
    return this.toPublicProfile(record);
  }

  private parseBatch(payload: unknown): PublicUserProfile[] {
    // User Service returns `{ items: ProfileResponse[] }`, not a bare array.
    let rawItems: unknown[];
    if (Array.isArray(payload)) {
      rawItems = payload;
    } else if (
      typeof payload === 'object' &&
      payload !== null &&
      Array.isArray((payload as { items?: unknown }).items)
    ) {
      rawItems = (payload as { items: unknown[] }).items;
    } else {
      throw new UserServiceError('INVALID_RESPONSE');
    }

    const profiles: PublicUserProfile[] = [];
    for (const item of rawItems) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const record = item as Record<string, unknown>;
      if (typeof record.id !== 'string') {
        continue;
      }
      profiles.push(this.toPublicProfile(record));
    }
    return profiles;
  }

  private toPublicProfile(record: Record<string, unknown>): PublicUserProfile {
    const displayName =
      typeof record.displayName === 'string' && record.displayName.trim().length > 0
        ? record.displayName
        : 'Libris reader';
    const avatarUrl =
      record.avatarUrl === null || record.avatarUrl === undefined
        ? null
        : typeof record.avatarUrl === 'string'
          ? record.avatarUrl
          : null;

    return {
      id: record.id as string,
      ...(typeof record.librisId === 'string'
        ? { librisId: record.librisId }
        : {}),
      displayName,
      avatarUrl,
      ...(typeof record.bio === 'string' || record.bio === null
        ? { bio: record.bio as string | null }
        : {}),
    };
  }
}