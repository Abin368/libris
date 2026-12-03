import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';

import { BookCatalogClient } from '../book-catalog/book-catalog.client.js';
import {
  buildActivityMetadata,
  type LibrisDomainEventPayload,
  REVIEW_UNPUBLISHED_ROUTING_KEY,
  ROUTING_KEY_TO_ACTIVITY_TYPE,
  type ActivityConsumerRoutingKey,
} from '../events/activity-events.js';
import type { ActivityType } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UserServiceClient } from '../user-service/user-service.client.js';
import { FollowService } from '../follow/follow.service.js';
import type { PaginationQuery } from './dto/social-params.dto.js';
import {
  type ActivityItemDto,
  type PaginatedActivitiesDto,
  toActorDto,
  toBookDto,
} from './dto/social-response.dto.js';
import type { ActivityMetadata } from '../events/activity-events.js';

@Injectable()
export class ActivitiesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(BookCatalogClient) private readonly books: BookCatalogClient,
    @Inject(UserServiceClient) private readonly users: UserServiceClient,
    @Inject(FollowService) private readonly follows: FollowService,
  ) {}

  async handleDomainEvent(
    routingKey: ActivityConsumerRoutingKey,
    payload: LibrisDomainEventPayload,
    eventId: string,
  ): Promise<void> {
    if (routingKey === REVIEW_UNPUBLISHED_ROUTING_KEY) {
      await this.softDeleteReviewActivity(payload);
      return;
    }

    const activityType = ROUTING_KEY_TO_ACTIVITY_TYPE[routingKey];

    if (activityType === 'REVIEW_PUBLISHED') {
      await this.upsertReviewPublished(payload, eventId, activityType);
      return;
    }

    await this.insertIdempotent(payload, eventId, activityType);
  }

  private async softDeleteReviewActivity(
    payload: LibrisDomainEventPayload,
  ): Promise<void> {
    if (typeof payload.reviewId !== 'string') {
      return;
    }
    await this.prisma.activity.updateMany({
      where: {
        reviewId: payload.reviewId,
        activityType: 'REVIEW_PUBLISHED',
        deletedAt: null,
      },
      data: { deletedAt: new Date() },
    });
  }

  private async upsertReviewPublished(
    payload: LibrisDomainEventPayload,
    eventId: string,
    activityType: ActivityType,
  ): Promise<void> {
    if (typeof payload.reviewId !== 'string') {
      return;
    }

    const actorId = payload.userId;
    const metadata = buildActivityMetadata(payload, activityType);
    const occurredAt = new Date(payload.occurredAt);
    const libraryEntryId =
      typeof payload.libraryEntryId === 'string'
        ? payload.libraryEntryId
        : null;

    const existing = await this.prisma.activity.findFirst({
      where: {
        activityType: 'REVIEW_PUBLISHED',
        reviewId: payload.reviewId,
      },
    });

    if (existing === null) {
      try {
        await this.prisma.activity.create({
          data: {
            eventId,
            actorId,
            bookId: payload.bookId,
            activityType,
            metadata: metadata as Prisma.InputJsonValue,
            reviewId: payload.reviewId,
            libraryEntryId,
            occurredAt,
          },
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          return;
        }
        throw error;
      }
      return;
    }

    await this.prisma.activity.update({
      where: { id: existing.id },
      data: {
        metadata: metadata as Prisma.InputJsonValue,
        occurredAt,
        deletedAt: null,
        bookId: payload.bookId,
        actorId,
        libraryEntryId,
      },
    });
  }

  private async insertIdempotent(
    payload: LibrisDomainEventPayload,
    eventId: string,
    activityType: ActivityType,
  ): Promise<void> {
    const metadata = buildActivityMetadata(payload, activityType);
    const occurredAt = new Date(payload.occurredAt);
    const libraryEntryId =
      typeof payload.libraryEntryId === 'string'
        ? payload.libraryEntryId
        : null;
    const reviewId =
      typeof payload.reviewId === 'string' ? payload.reviewId : null;

    try {
      await this.prisma.activity.create({
        data: {
          eventId,
          actorId: payload.userId,
          bookId: payload.bookId,
          activityType,
          metadata: metadata as Prisma.InputJsonValue,
          reviewId,
          libraryEntryId,
          occurredAt,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return;
      }
      throw error;
    }
  }

  async getFeed(
    viewerId: string,
    query: PaginationQuery,
    authorization: string,
  ): Promise<PaginatedActivitiesDto> {
    const actorIds = await this.follows.feedActorIds(viewerId);
    return this.listActivitiesForActors(actorIds, query, authorization);
  }

  async getUserActivities(
    userId: string,
    query: PaginationQuery,
    authorization: string,
  ): Promise<PaginatedActivitiesDto> {
    return this.listActivitiesForActors([userId], query, authorization);
  }

  private async listActivitiesForActors(
    actorIds: string[],
    query: PaginationQuery,
    authorization: string,
  ): Promise<PaginatedActivitiesDto> {
    const where = {
      actorId: { in: actorIds },
      deletedAt: null,
    };

    const [total, rows] = await Promise.all([
      this.prisma.activity.count({ where }),
      this.prisma.activity.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        skip: query.offset,
        take: query.limit,
      }),
    ]);

    const actorIdSet = [...new Set(rows.map((r) => r.actorId))];
    const bookIdSet = [...new Set(rows.map((r) => r.bookId))];

    const [profiles, bookMap] = await Promise.all([
      this.users.getProfilesBatch(actorIdSet, authorization),
      this.books.getBooksByIds(bookIdSet, authorization),
    ]);

    const items: ActivityItemDto[] = rows.map((row) => {
      const profile = profiles.get(row.actorId);
      const actor = profile
        ? toActorDto(profile)
        : {
            id: row.actorId,
            displayName: 'Unknown reader',
            avatarUrl: null,
          };
      return {
        id: row.id,
        activityType: row.activityType,
        occurredAt: row.occurredAt.toISOString(),
        actor,
        book: toBookDto(bookMap.get(row.bookId) ?? null),
        metadata: row.metadata as ActivityMetadata,
        reviewId: row.reviewId,
        libraryEntryId: row.libraryEntryId,
      };
    });

    return {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.includes('event_id') || target.includes('activities_event_id_key');
  }
  if (typeof target === 'string') {
    return target.includes('event_id');
  }
  return true;
}