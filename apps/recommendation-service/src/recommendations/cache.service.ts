import { Inject, Injectable } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { RecommendationListResponse } from './dto/recommendation-response.dto.js';
import { RecommendationSettings } from './recommendation.settings.js';

export type CacheKind = 'personalized' | 'popular' | 'discover' | 'similar';

@Injectable()
export class CacheService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RecommendationSettings)
    private readonly settings: RecommendationSettings,
  ) {}

  async read(
    userId: string,
    kind: CacheKind,
    contextKey: string,
  ): Promise<RecommendationListResponse | null> {
    const row = await this.prisma.recommendationCache.findUnique({
      where: {
        userId_kind_contextKey: {
          userId,
          kind,
          contextKey,
        },
      },
    });

    if (!row || row.expiresAt.getTime() <= Date.now()) {
      return null;
    }

    const payload = row.payload as unknown as RecommendationListResponse;
    return { ...payload, cacheHit: true };
  }

  async write(
    userId: string,
    kind: CacheKind,
    contextKey: string,
    payload: RecommendationListResponse,
  ): Promise<void> {
    const expiresAt = new Date(Date.now() + this.settings.cacheTtlMs);
    const jsonPayload = payload as unknown as Prisma.InputJsonValue;
    await this.prisma.recommendationCache.upsert({
      where: {
        userId_kind_contextKey: {
          userId,
          kind,
          contextKey,
        },
      },
      create: {
        userId,
        kind,
        contextKey,
        payload: jsonPayload,
        expiresAt,
      },
      update: {
        payload: jsonPayload,
        expiresAt,
      },
    });
  }

  async invalidateUser(userId: string): Promise<void> {
    await this.prisma.recommendationCache.deleteMany({ where: { userId } });
  }

  /** Clears every cached recommendation list (all users and kinds). */
  async invalidateAll(): Promise<void> {
    await this.prisma.recommendationCache.deleteMany();
  }

  /**
   * Drops caches that may embed stale `coverImageUrl` for a book/volume.
   * Lists are stored as opaque JSON; clearing all rows is safest.
   */
  async invalidateCover(
    _bookId: string,
    _providerVolumeId: string,
  ): Promise<void> {
    await this.invalidateAll();
  }
}