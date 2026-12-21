import { randomUUID } from 'node:crypto';

import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import type { ActivityComment, Prisma } from '../generated/prisma/client.js';
import { BlockQueryService } from '../friendship/block-query.service.js';
import { FriendQueryService } from '../friendship/friend-query.service.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { encodeCursor, type CursorPageQuery } from '../social/dto/cursor.js';
import { toActorDto, type ActorDto } from '../social/dto/social-response.dto.js';
import {
  UserServiceClient,
  type PublicUserProfile,
} from '../user-service/user-service.client.js';
import { ActivityAccessService } from './activity-access.service.js';
import { countVisibleComments, countVisibleLikes } from './engagement-counts.js';
import type {
  ActivityEngagementDto,
  CommentDto,
  LikeStateDto,
  PaginatedCommentsDto,
} from './dto/engagement.dto.js';
import { EngagementSettings } from './engagement.settings.js';
import { toActivityCommentedOutboxEvent } from './events/activity-commented.event.js';
import { toActivityLikedOutboxEvent } from './events/activity-liked.event.js';

@Injectable()
export class EngagementService {
  private readonly logger = new Logger(EngagementService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ActivityAccessService) private readonly access: ActivityAccessService,
    @Inject(EngagementSettings) private readonly settings: EngagementSettings,
    @Inject(OutboxWriterService) private readonly outbox: OutboxWriterService,
    @Inject(UserServiceClient) private readonly users: UserServiceClient,
    @Inject(BlockQueryService) private readonly blocks: BlockQueryService,
    @Inject(FriendQueryService) private readonly friends: FriendQueryService,
  ) {}

  get enabled(): boolean {
    return this.settings.enabled;
  }

  async like(viewerId: string, activityId: string): Promise<LikeStateDto> {
    this.assertEnabled();
    return this.prisma.$transaction(async (tx) => {
      const activity = await this.access.requireEngageableLocked(
        tx,
        viewerId,
        activityId,
      );
      const likeId = randomUUID();
      // ON CONFLICT DO NOTHING: a duplicate like neither errors (which would
      // abort the transaction) nor emits a second event.
      const { count } = await tx.activityLike.createMany({
        data: [{ id: likeId, activityId, userId: viewerId }],
        skipDuplicates: true,
      });
      if (count === 1 && activity.actorId !== viewerId) {
        await this.outbox.enqueue(
          tx,
          toActivityLikedOutboxEvent({
            activityId,
            likeId,
            likerId: viewerId,
            activityOwnerId: activity.actorId,
            activityType: activity.activityType,
          }),
        );
      }
      const likeCount = await visibleLikeCount(tx, viewerId, activityId);
      return { activityId, liked: true, likeCount };
    });
  }

  async unlike(viewerId: string, activityId: string): Promise<LikeStateDto> {
    this.assertEnabled();
    return this.prisma.$transaction(async (tx) => {
      await this.access.requireEngageableLocked(tx, viewerId, activityId);
      await tx.activityLike.deleteMany({
        where: { activityId, userId: viewerId },
      });
      const likeCount = await visibleLikeCount(tx, viewerId, activityId);
      return { activityId, liked: false, likeCount };
    });
  }

  async listComments(
    viewerId: string,
    activityId: string,
    query: CursorPageQuery,
    authorization: string,
  ): Promise<PaginatedCommentsDto> {
    this.assertEnabled();
    const activity = await this.access.requireVisible(viewerId, activityId);
    const hidden = await this.hiddenForViewerAndOwner(
      viewerId,
      activity.actorId,
    );
    const base = {
      activityId,
      ...(hidden.length > 0 ? { authorId: { notIn: hidden } } : {}),
    };
    const cursor = query.cursor;
    const where = cursor
      ? {
          AND: [
            base,
            {
              OR: [
                { createdAt: { gt: cursor.at } },
                { createdAt: cursor.at, id: { gt: cursor.id } },
              ],
            },
          ],
        }
      : base;

    const [total, rows] = await Promise.all([
      this.prisma.activityComment.count({ where: base }),
      this.prisma.activityComment.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: query.limit + 1,
      }),
    ]);

    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    const profiles = await this.users.getProfilesBatch(
      page.map((row) => row.authorId),
      authorization,
    );

    return {
      items: page.map((row) =>
        toCommentDto(row, viewerId, activity.actorId, profiles),
      ),
      total,
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor({ at: last.createdAt, id: last.id })
          : null,
    };
  }

  async addComment(
    viewerId: string,
    activityId: string,
    body: string,
    authorization: string,
  ): Promise<CommentDto> {
    this.assertEnabled();
    const { comment, ownerId } = await this.prisma.$transaction(async (tx) => {
      await this.assertCommentRateAllowed(tx, viewerId);
      const activity = await this.access.requireEngageableLocked(
        tx,
        viewerId,
        activityId,
      );
      const created = await tx.activityComment.create({
        data: { activityId, authorId: viewerId, body },
      });
      if (activity.actorId !== viewerId) {
        await this.outbox.enqueue(
          tx,
          toActivityCommentedOutboxEvent({
            activityId,
            commentId: created.id,
            authorId: viewerId,
            activityOwnerId: activity.actorId,
            activityType: activity.activityType,
          }),
        );
      }
      return { comment: created, ownerId: activity.actorId };
    });

    const profiles = await this.profilesAfterCommit([viewerId], authorization);
    return toCommentDto(comment, viewerId, ownerId, profiles);
  }

  async editComment(
    viewerId: string,
    activityId: string,
    commentId: string,
    body: string,
    authorization: string,
  ): Promise<CommentDto> {
    this.assertEnabled();
    const { comment, ownerId } = await this.prisma.$transaction(async (tx) => {
      const activity = await this.access.requireEngageableLocked(
        tx,
        viewerId,
        activityId,
      );
      const existing = await tx.activityComment.findUnique({
        where: { id: commentId },
      });
      if (existing === null || existing.activityId !== activityId) {
        throw new NotFoundException('Comment not found');
      }
      if (existing.authorId !== viewerId) {
        throw new ForbiddenException('Only the author can edit this comment');
      }
      if (existing.body === body) {
        return { comment: existing, ownerId: activity.actorId };
      }
      const updated = await tx.activityComment.update({
        where: { id: commentId },
        data: { body, editedAt: new Date() },
      });
      return { comment: updated, ownerId: activity.actorId };
    });

    const profiles = await this.profilesAfterCommit([viewerId], authorization);
    return toCommentDto(comment, viewerId, ownerId, profiles);
  }

  /**
   * Authors may always remove their own comment, even after losing access to
   * the activity; the activity owner may remove any comment on it.
   */
  async deleteComment(
    viewerId: string,
    activityId: string,
    commentId: string,
  ): Promise<void> {
    this.assertEnabled();
    const comment = await this.prisma.activityComment.findUnique({
      where: { id: commentId },
      include: { activity: { select: { actorId: true } } },
    });
    if (comment === null || comment.activityId !== activityId) {
      throw new NotFoundException('Comment not found');
    }
    if (comment.authorId === viewerId || comment.activity.actorId === viewerId) {
      await this.prisma.activityComment.deleteMany({ where: { id: commentId } });
      return;
    }
    await this.access.requireVisible(viewerId, activityId);
    throw new ForbiddenException('You cannot delete this comment');
  }

  /**
   * Per-activity engagement for a page of feed items; `null` while disabled.
   *
   * Only the activity owner and their accepted friends (with no block in
   * either direction) get an entry. Everyone else sees public activity items
   * with `engagement: null`, so counts and like state never leak to them.
   */
  async summarize(
    viewerId: string,
    activities: ReadonlyArray<{ id: string; actorId: string }>,
  ): Promise<Map<string, ActivityEngagementDto> | null> {
    if (!this.settings.enabled) {
      return null;
    }
    const result = new Map<string, ActivityEngagementDto>();
    if (activities.length === 0) {
      return result;
    }

    const otherActors = [
      ...new Set(
        activities
          .map((activity) => activity.actorId)
          .filter((actorId) => actorId !== viewerId),
      ),
    ];
    const [friendIds, hidden] = await Promise.all([
      this.friends.friendIdsAmong(viewerId, otherActors),
      this.blocks.hiddenIdsAmong(viewerId, otherActors),
    ]);
    const eligible = activities.filter(
      (activity) =>
        activity.actorId === viewerId ||
        (friendIds.has(activity.actorId) && !hidden.has(activity.actorId)),
    );
    if (eligible.length === 0) {
      return result;
    }
    const ids = eligible.map((activity) => activity.id);

    const [likes, comments, viewerLikes] = await Promise.all([
      countVisibleLikes(this.prisma, viewerId, ids),
      countVisibleComments(this.prisma, viewerId, ids),
      this.prisma.activityLike.findMany({
        where: { activityId: { in: ids }, userId: viewerId },
        select: { activityId: true },
      }),
    ]);
    const liked = new Set(viewerLikes.map((row) => row.activityId));

    for (const activity of eligible) {
      result.set(activity.id, {
        likeCount: likes.get(activity.id) ?? 0,
        commentCount: comments.get(activity.id) ?? 0,
        likedByViewer: liked.has(activity.id),
        canInteract: true,
      });
    }
    return result;
  }

  /**
   * Per-user cap on new comments, independent of the gateway's per-IP limit.
   * A per-user advisory lock serialises the count-then-insert so parallel
   * requests cannot overshoot. Taken before the pair lock; nothing takes the
   * locks in the opposite order, so this cannot deadlock.
   */
  private async assertCommentRateAllowed(
    tx: Prisma.TransactionClient,
    viewerId: string,
  ): Promise<void> {
    const lockKey = `activity-comment-rate:${viewerId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0::bigint))`;
    const since = new Date(Date.now() - this.settings.commentRateWindowMs);
    const recent = await tx.activityComment.count({
      where: { authorId: viewerId, createdAt: { gte: since } },
    });
    if (recent >= this.settings.commentRateLimit) {
      throw new HttpException(
        'You are commenting too often. Try again shortly.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Authors hidden from comment listings: blocked with the viewer or the owner. */
  private async hiddenForViewerAndOwner(
    viewerId: string,
    ownerId: string,
  ): Promise<string[]> {
    const [viewerHidden, ownerHidden] = await Promise.all([
      this.blocks.hiddenPeerIds(viewerId),
      ownerId === viewerId
        ? Promise.resolve([] as string[])
        : this.blocks.hiddenPeerIds(ownerId),
    ]);
    return [...new Set([...viewerHidden, ...ownerHidden])];
  }

  private assertEnabled(): void {
    if (!this.settings.enabled) {
      throw new ServiceUnavailableException(
        'Activity likes and comments are not enabled',
      );
    }
  }

  /** The write already committed; a profile lookup failure must not fail it. */
  private async profilesAfterCommit(
    ids: string[],
    authorization: string,
  ): Promise<Map<string, PublicUserProfile>> {
    try {
      return await this.users.getProfilesBatch(ids, authorization);
    } catch {
      this.logger.warn('Profile enrichment failed after comment write');
      return new Map();
    }
  }
}

async function visibleLikeCount(
  tx: Prisma.TransactionClient,
  viewerId: string,
  activityId: string,
): Promise<number> {
  const counts = await countVisibleLikes(tx, viewerId, [activityId]);
  return counts.get(activityId) ?? 0;
}

function toCommentDto(
  row: ActivityComment,
  viewerId: string,
  activityOwnerId: string,
  profiles: Map<string, PublicUserProfile>,
): CommentDto {
  const profile = profiles.get(row.authorId);
  const author: ActorDto = profile
    ? toActorDto(profile)
    : {
        id: row.authorId,
        librisId: null,
        displayName: 'Unknown reader',
        avatarUrl: null,
      };
  return {
    id: row.id,
    activityId: row.activityId,
    author,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    canEdit: row.authorId === viewerId,
    canDelete: row.authorId === viewerId || activityOwnerId === viewerId,
  };
}
