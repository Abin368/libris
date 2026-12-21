import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

import { BookCatalogClient } from '../book-catalog/book-catalog.client.js';
import { ActivityAccessService } from '../engagement/activity-access.service.js';
import { EngagementService } from '../engagement/engagement.service.js';
import {
  buildActivityMetadata,
  type LibrisDomainEventPayload,
  READING_PROGRESS_UPDATED_ROUTING_KEY,
  REVIEW_UNPUBLISHED_ROUTING_KEY,
  ROUTING_KEY_TO_ACTIVITY_TYPE,
  type ActivityConsumerRoutingKey,
} from '../events/activity-events.js';
import type { Activity, ActivityType } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UserServiceClient } from '../user-service/user-service.client.js';
import { FollowService } from '../follow/follow.service.js';
import { BlockQueryService } from '../friendship/block-query.service.js';
import { FriendQueryService } from '../friendship/friend-query.service.js';
import { encodeCursor, type CursorPageQuery } from './dto/cursor.js';
import type { PaginationQuery } from './dto/social-params.dto.js';
import {
  type ActivityItemDto,
  type FriendFeedPageDto,
  type PaginatedActivitiesDto,
  toActorDto,
  toBookDto,
} from './dto/social-response.dto.js';
import type { ActivityMetadata } from '../events/activity-events.js';
import { isUniqueViolationOn } from '../prisma/unique-violation.js';
import {
  decideProgressActivity,
  lastProgressEventAt,
  PROGRESS_EVENT_AT_KEY,
} from './progress-coalescing.js';

/** Activity types shown on the friend feed. */
export const FRIEND_FEED_ACTIVITY_TYPES: readonly ActivityType[] = [
  'READING_STARTED',
  'READING_PROGRESS_UPDATED',
  'BOOK_COMPLETED',
  'REVIEW_PUBLISHED',
];

@Injectable()
export class ActivitiesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(BookCatalogClient) private readonly books: BookCatalogClient,
    @Inject(UserServiceClient) private readonly users: UserServiceClient,
    @Inject(FollowService) private readonly follows: FollowService,
    @Inject(BlockQueryService) private readonly blocks: BlockQueryService,
    @Inject(FriendQueryService) private readonly friends: FriendQueryService,
    @Inject(EngagementService) private readonly engagement: EngagementService,
    @Inject(ActivityAccessService) private readonly access: ActivityAccessService,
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

    if (routingKey === READING_PROGRESS_UPDATED_ROUTING_KEY) {
      await this.coalesceProgress(payload, eventId);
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

  /**
   * One feed item per burst of progress updates on a (reader, book). The
   * scope and advisory lock never depend on `libraryEntryId`, so an event
   * with and an event without it cannot bypass each other's deduplication.
   */
  private async coalesceProgress(
    payload: LibrisDomainEventPayload,
    eventId: string,
  ): Promise<void> {
    const activityType: ActivityType = 'READING_PROGRESS_UPDATED';
    const occurredAt = new Date(payload.occurredAt);
    const libraryEntryId =
      typeof payload.libraryEntryId === 'string'
        ? payload.libraryEntryId
        : null;
    const scope = { actorId: payload.userId, bookId: payload.bookId };
    const lockKey = progressLockKey(payload.userId, payload.bookId);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0::bigint))`;

        const latest = await tx.activity.findFirst({
          where: { ...scope, activityType, deletedAt: null },
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        });
        const decision = decideProgressActivity(
          {
            currentPage: payload.currentPage,
            totalPages: payload.totalPagesSnapshot,
            occurredAt,
          },
          latest
            ? {
                currentPage: metadataNumber(latest, 'currentPage'),
                occurredAt: latest.occurredAt,
                lastEventAt: lastProgressEventAt(
                  latest.metadata,
                  latest.occurredAt,
                ),
              }
            : null,
        );

        const metadata: ActivityMetadata = {
          ...buildActivityMetadata(payload, activityType),
          [PROGRESS_EVENT_AT_KEY]: occurredAt.toISOString(),
        };
        if (decision === 'update' && latest !== null) {
          await tx.activity.update({
            where: { id: latest.id },
            data: { metadata: metadata as Prisma.InputJsonValue },
          });
          return;
        }
        if (decision === 'touch' && latest !== null) {
          await tx.activity.update({
            where: { id: latest.id },
            data: {
              metadata: {
                ...(latest.metadata as ActivityMetadata),
                [PROGRESS_EVENT_AT_KEY]: occurredAt.toISOString(),
              } as Prisma.InputJsonValue,
            },
          });
          return;
        }
        if (decision !== 'insert') {
          return;
        }
        const duplicate = await tx.activity.findUnique({
          where: { eventId },
          select: { id: true },
        });
        if (duplicate !== null) {
          return;
        }
        await tx.activity.create({
          data: {
            eventId,
            actorId: payload.userId,
            bookId: payload.bookId,
            activityType,
            metadata: metadata as Prisma.InputJsonValue,
            reviewId: null,
            libraryEntryId,
            occurredAt,
          },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return;
      }
      throw error;
    }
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
    return this.listActivitiesForActors(
      actorIds,
      query,
      authorization,
      viewerId,
    );
  }

  /**
   * Reading and review activity from the viewer and accepted friends, newest
   * first, with keyset pagination so new items never shift later pages.
   */
  async getFriendFeed(
    viewerId: string,
    query: CursorPageQuery,
    authorization: string,
  ): Promise<FriendFeedPageDto> {
    const friendIds = await this.friends.friendIds(viewerId);
    const hidden = await this.blocks.hiddenIdsAmong(viewerId, friendIds);
    const actorIds = [
      viewerId,
      ...friendIds.filter((id) => !hidden.has(id)),
    ];

    const base: Prisma.ActivityWhereInput = {
      actorId: { in: actorIds },
      activityType: { in: [...FRIEND_FEED_ACTIVITY_TYPES] },
      deletedAt: null,
    };
    const cursor = query.cursor;
    const where: Prisma.ActivityWhereInput = cursor
      ? {
          AND: [
            base,
            {
              OR: [
                { occurredAt: { lt: cursor.at } },
                { occurredAt: cursor.at, id: { lt: cursor.id } },
              ],
            },
          ],
        }
      : base;

    const rows = await this.prisma.activity.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);

    return {
      items: await this.toItems(page, viewerId, authorization),
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor({ at: last.occurredAt, id: last.id })
          : null,
    };
  }

  /** Friend-only activity detail (deep link target for notifications). */
  async getActivity(
    viewerId: string,
    activityId: string,
    authorization: string,
  ): Promise<ActivityItemDto> {
    const activity = await this.access.requireVisible(viewerId, activityId);
    const [item] = await this.toItems([activity], viewerId, authorization);
    return item!;
  }

  async getUserActivities(
    userId: string,
    query: PaginationQuery,
    authorization: string,
    viewerId: string,
  ): Promise<PaginatedActivitiesDto> {
    if (
      viewerId !== userId &&
      (await this.blocks.isHiddenPair(viewerId, userId))
    ) {
      throw new NotFoundException('User not found');
    }
    return this.listActivitiesForActors(
      [userId],
      query,
      authorization,
      viewerId,
    );
  }

  private async listActivitiesForActors(
    actorIds: string[],
    query: PaginationQuery,
    authorization: string,
    viewerId: string,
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

    return {
      items: await this.toItems(rows, viewerId, authorization),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  /** One profile batch, one bounded catalog batch, one engagement summary. */
  private async toItems(
    rows: Activity[],
    viewerId: string,
    authorization: string,
  ): Promise<ActivityItemDto[]> {
    const actorIdSet = [...new Set(rows.map((r) => r.actorId))];
    const bookIdSet = [...new Set(rows.map((r) => r.bookId))];

    const [profiles, bookMap, engagement] = await Promise.all([
      this.users.getProfilesBatch(actorIdSet, authorization),
      this.books.getBooksByIds(bookIdSet, authorization),
      this.engagement.summarize(viewerId, rows),
    ]);

    return rows.map((row) => {
      const profile = profiles.get(row.actorId);
      const actor = profile
        ? toActorDto(profile)
        : {
            id: row.actorId,
            librisId: null,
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
        engagement: engagement?.get(row.id) ?? null,
      };
    });
  }
}

function metadataNumber(activity: Activity, key: string): number | null {
  const metadata = activity.metadata;
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) {
    return null;
  }
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function progressLockKey(userId: string, bookId: string): string {
  return `activity-progress:${userId}:${bookId}`;
}

/** Duplicate delivery of an already materialised event (unique `event_id`). */
function isUniqueViolation(error: unknown): boolean {
  return isUniqueViolationOn(error, ['event_id', 'activities_event_id_key']);
}
