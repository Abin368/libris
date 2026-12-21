import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { FriendRequestStatus, Prisma } from '../generated/prisma/client.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PaginationQuery } from '../social/dto/social-params.dto.js';
import { toUserUnfollowedOutboxEvent } from '../follow/events/user-unfollowed.event.js';
import { UserServiceClient } from '../user-service/user-service.client.js';
import { UserServiceError } from '../user-service/user-service.errors.js';
import type { PublicUserProfile } from '../user-service/user-service.client.js';
import { BlockQueryService } from './block-query.service.js';
import type {
  AcceptFriendRequestResponse,
  BlockListItemDto,
  DiscoveryQuery,
  FriendListItemDto,
  FriendRequestItemDto,
  PaginatedBlocksDto,
  PaginatedDiscoveryDto,
  PaginatedFriendRequestsDto,
  PaginatedFriendsDto,
  RelationshipStatus,
  RelationshipUserDto,
  SendFriendRequestDto,
  SendFriendRequestResponse,
} from './dto/friendship.dto.js';
import { toFriendRequestAcceptedOutboxEvent } from './events/friend-request-accepted.event.js';
import { toFriendRequestSentOutboxEvent } from './events/friend-request-sent.event.js';
import { toUserBlockedOutboxEvent } from './events/user-blocked.event.js';
import { toUserUnblockedOutboxEvent } from './events/user-unblocked.event.js';
import {
  acquirePairLock,
  canonicalPair,
  isUniqueConstraintViolation,
} from './pair.js';

@Injectable()
export class FriendshipService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UserServiceClient) private readonly users: UserServiceClient,
    @Inject(OutboxWriterService) private readonly outbox: OutboxWriterService,
    @Inject(BlockQueryService) private readonly blocks: BlockQueryService,
  ) {}

  async sendRequest(
    requesterId: string,
    dto: SendFriendRequestDto,
    authorization: string,
  ): Promise<{ created: boolean; body: SendFriendRequestResponse }> {
    if (dto.userId !== undefined && dto.userId === requesterId) {
      throw new BadRequestException('Cannot send a friend request to yourself');
    }
    const target = await this.resolveTarget(dto, authorization);
    if (requesterId === target.id) {
      throw new BadRequestException('Cannot send a friend request to yourself');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await acquirePairLock(tx, requesterId, target.id);
      const state = await this.readPairState(tx, requesterId, target.id);

      if (state.blocked) {
        throw new NotFoundException('User not found');
      }

      if (state.friendship !== null) {
        return {
          created: false,
          body: this.sendBody(
            target,
            'already_friends',
            'ACCEPTED',
            null,
            state.friendship.id,
          ),
        };
      }

      if (state.outgoingPending !== null) {
        return {
          created: false,
          body: this.sendBody(
            target,
            'already_pending',
            'PENDING',
            state.outgoingPending.id,
            null,
          ),
        };
      }

      if (state.incomingPending !== null) {
        const accepted = await this.acceptLocked(
          tx,
          state.incomingPending,
          requesterId,
        );
        return {
          created: false,
          body: this.sendBody(
            target,
            'auto_accepted',
            'ACCEPTED',
            accepted.requestId,
            accepted.friendshipId,
          ),
        };
      }

      try {
        const created = await tx.friendRequest.create({
          data: {
            requesterId,
            recipientId: target.id,
            status: 'PENDING',
          },
        });
        await this.outbox.enqueue(
          tx,
          toFriendRequestSentOutboxEvent({
            requestId: created.id,
            requesterId,
            recipientId: target.id,
          }),
        );
        return {
          created: true,
          body: this.sendBody(
            target,
            'created',
            'PENDING',
            created.id,
            null,
          ),
        };
      } catch (error) {
        if (!isUniqueConstraintViolation(error)) {
          throw error;
        }
        const retry = await this.readPairState(tx, requesterId, target.id);
        if (retry.outgoingPending !== null) {
          return {
            created: false,
            body: this.sendBody(
              target,
              'already_pending',
              'PENDING',
              retry.outgoingPending.id,
              null,
            ),
          };
        }
        if (retry.friendship !== null) {
          return {
            created: false,
            body: this.sendBody(
              target,
              'already_friends',
              'ACCEPTED',
              null,
              retry.friendship.id,
            ),
          };
        }
        throw error;
      }
    });

    return result;
  }

  async listIncoming(
    userId: string,
    query: PaginationQuery,
    authorization: string,
  ): Promise<PaginatedFriendRequestsDto> {
    return this.listRequests(userId, 'incoming', query, authorization);
  }

  async listOutgoing(
    userId: string,
    query: PaginationQuery,
    authorization: string,
  ): Promise<PaginatedFriendRequestsDto> {
    return this.listRequests(userId, 'outgoing', query, authorization);
  }

  async accept(
    actorId: string,
    requestId: string,
    authorization: string,
  ): Promise<AcceptFriendRequestResponse> {
    const existing = await this.prisma.friendRequest.findUnique({
      where: { id: requestId },
    });
    if (existing === null) {
      throw new NotFoundException('Friend request not found');
    }
    if (existing.recipientId !== actorId) {
      throw new ForbiddenException('Only the recipient can accept this request');
    }

    const other = await this.requireVisibleProfile(
      actorId,
      existing.requesterId,
      authorization,
    );

    return await this.prisma.$transaction(async (tx) => {
      await acquirePairLock(tx, existing.requesterId, existing.recipientId);
      const current = await tx.friendRequest.findUnique({
        where: { id: requestId },
      });
      if (current === null) {
        throw new NotFoundException('Friend request not found');
      }
      if (current.recipientId !== actorId) {
        throw new ForbiddenException(
          'Only the recipient can accept this request',
        );
      }

      const state = await this.readPairState(
        tx,
        current.requesterId,
        current.recipientId,
      );
      if (state.blocked) {
        throw new NotFoundException('Friend request not found');
      }

      if (current.status === 'ACCEPTED' && state.friendship !== null) {
        return {
          requestId: current.id,
          status: 'ACCEPTED' as const,
          friendshipId: state.friendship.id,
          user: toRelationshipUser(other),
        };
      }
      if (current.status !== 'PENDING') {
        throw new ConflictException('Friend request is no longer pending');
      }

      const accepted = await this.acceptLocked(tx, current, actorId);
      return {
        requestId: accepted.requestId,
        status: 'ACCEPTED' as const,
        friendshipId: accepted.friendshipId,
        user: toRelationshipUser(other),
      };
    });
  }

  async reject(actorId: string, requestId: string): Promise<void> {
    const existing = await this.prisma.friendRequest.findUnique({
      where: { id: requestId },
    });
    if (existing === null) {
      throw new NotFoundException('Friend request not found');
    }
    if (existing.recipientId !== actorId) {
      throw new ForbiddenException('Only the recipient can reject this request');
    }

    await this.prisma.$transaction(async (tx) => {
      await acquirePairLock(tx, existing.requesterId, existing.recipientId);
      const current = await tx.friendRequest.findUnique({
        where: { id: requestId },
      });
      if (current === null) {
        throw new NotFoundException('Friend request not found');
      }
      if (current.recipientId !== actorId) {
        throw new ForbiddenException(
          'Only the recipient can reject this request',
        );
      }
      if (current.status === 'REJECTED') {
        return;
      }
      if (current.status !== 'PENDING') {
        throw new ConflictException('Friend request is no longer pending');
      }
      await tx.friendRequest.update({
        where: { id: current.id },
        data: { status: 'REJECTED', respondedAt: new Date() },
      });
    });
  }

  async cancel(actorId: string, requestId: string): Promise<void> {
    const existing = await this.prisma.friendRequest.findUnique({
      where: { id: requestId },
    });
    if (existing === null) {
      throw new NotFoundException('Friend request not found');
    }
    if (existing.requesterId !== actorId) {
      throw new ForbiddenException('Only the requester can cancel this request');
    }

    await this.prisma.$transaction(async (tx) => {
      await acquirePairLock(tx, existing.requesterId, existing.recipientId);
      const current = await tx.friendRequest.findUnique({
        where: { id: requestId },
      });
      if (current === null) {
        throw new NotFoundException('Friend request not found');
      }
      if (current.requesterId !== actorId) {
        throw new ForbiddenException(
          'Only the requester can cancel this request',
        );
      }
      if (current.status === 'CANCELLED') {
        return;
      }
      if (current.status !== 'PENDING') {
        throw new ConflictException('Friend request is no longer pending');
      }
      await tx.friendRequest.update({
        where: { id: current.id },
        data: { status: 'CANCELLED', respondedAt: new Date() },
      });
    });
  }

  async listFriends(
    userId: string,
    query: PaginationQuery,
    authorization: string,
  ): Promise<PaginatedFriendsDto> {
    const hidden = await this.blocks.hiddenPeerIds(userId);
    const where = {
      OR: [{ userLowId: userId }, { userHighId: userId }],
      ...(hidden.length > 0
        ? {
            NOT: {
              OR: [
                { userLowId: { in: hidden } },
                { userHighId: { in: hidden } },
              ],
            },
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.friendship.count({ where }),
      this.prisma.friendship.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: query.offset,
        take: query.limit,
      }),
    ]);

    const ids = rows.map((row) =>
      row.userLowId === userId ? row.userHighId : row.userLowId,
    );
    const profiles = await this.users.getProfilesBatch(ids, authorization);
    const items: FriendListItemDto[] = rows.map((row, index) => {
      const otherId = ids[index]!;
      const profile = profiles.get(otherId);
      return {
        userId: otherId,
        since: row.createdAt.toISOString(),
        profile: profile
          ? toRelationshipUser(profile)
          : fallbackUser(otherId),
      };
    });

    return { items, total, limit: query.limit, offset: query.offset };
  }

  async unfriend(actorId: string, otherId: string): Promise<void> {
    if (actorId === otherId) {
      throw new BadRequestException('Cannot unfriend yourself');
    }

    await this.prisma.$transaction(async (tx) => {
      await acquirePairLock(tx, actorId, otherId);
      const pair = canonicalPair(actorId, otherId);
      const existing = await tx.friendship.findUnique({
        where: {
          userLowId_userHighId: {
            userLowId: pair.low,
            userHighId: pair.high,
          },
        },
      });
      if (existing === null) {
        return;
      }
      await tx.friendship.delete({ where: { id: existing.id } });
    });
  }

  async block(
    actorId: string,
    targetId: string,
    authorization: string,
  ): Promise<{ created: boolean }> {
    if (actorId === targetId) {
      throw new BadRequestException('Cannot block yourself');
    }
    await this.requireBlockableTarget(actorId, targetId, authorization);

    return await this.prisma.$transaction(async (tx) => {
      await acquirePairLock(tx, actorId, targetId);

      const existing = await tx.userBlock.findUnique({
        where: {
          blockerId_blockedId: { blockerId: actorId, blockedId: targetId },
        },
      });
      if (existing !== null) {
        await this.teardownBlockedPair(tx, actorId, targetId);
        return { created: false };
      }

      let created;
      try {
        created = await tx.userBlock.create({
          data: { blockerId: actorId, blockedId: targetId },
        });
      } catch (error) {
        if (!isUniqueConstraintViolation(error)) {
          throw error;
        }
        await this.teardownBlockedPair(tx, actorId, targetId);
        return { created: false };
      }

      await this.teardownBlockedPair(tx, actorId, targetId);
      await this.outbox.enqueue(
        tx,
        toUserBlockedOutboxEvent({
          blockId: created.id,
          blockerId: actorId,
          blockedId: targetId,
        }),
      );
      return { created: true };
    });
  }

  async unblock(actorId: string, targetId: string): Promise<void> {
    if (actorId === targetId) {
      throw new BadRequestException('Cannot unblock yourself');
    }

    await this.prisma.$transaction(async (tx) => {
      await acquirePairLock(tx, actorId, targetId);
      const existing = await tx.userBlock.findUnique({
        where: {
          blockerId_blockedId: { blockerId: actorId, blockedId: targetId },
        },
      });
      if (existing === null) {
        return;
      }
      await tx.userBlock.delete({ where: { id: existing.id } });
      await this.outbox.enqueue(
        tx,
        toUserUnblockedOutboxEvent({
          blockId: existing.id,
          blockerId: actorId,
          blockedId: targetId,
        }),
      );
    });
  }

  async listBlocks(
    userId: string,
    query: PaginationQuery,
    authorization: string,
  ): Promise<PaginatedBlocksDto> {
    const [total, rows] = await Promise.all([
      this.prisma.userBlock.count({ where: { blockerId: userId } }),
      this.prisma.userBlock.findMany({
        where: { blockerId: userId },
        orderBy: { createdAt: 'desc' },
        skip: query.offset,
        take: query.limit,
      }),
    ]);
    const ids = rows.map((row) => row.blockedId);
    const profiles = await this.users.getProfilesBatch(ids, authorization);
    const items: BlockListItemDto[] = rows.map((row) => {
      const profile = profiles.get(row.blockedId);
      return {
        userId: row.blockedId,
        createdAt: row.createdAt.toISOString(),
        profile: profile
          ? toRelationshipUser(profile)
          : fallbackUser(row.blockedId),
      };
    });
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async searchDiscoverable(
    viewerId: string,
    query: DiscoveryQuery,
    authorization: string,
  ): Promise<PaginatedDiscoveryDto> {
    const page = await this.users.searchProfiles(query, authorization);
    const candidateIds = page.items
      .map((item) => item.id)
      .filter((id) => id !== viewerId);
    const hidden = await this.blocks.hiddenIdsAmong(viewerId, candidateIds);
    const visible = page.items.filter(
      (item) => item.id !== viewerId && !hidden.has(item.id),
    );
    const relationships = await this.relationshipMap(
      viewerId,
      visible.map((item) => item.id),
    );

    return {
      items: visible.map((item) => ({
        id: item.id,
        librisId: item.librisId ?? null,
        displayName: item.displayName,
        bio: item.bio ?? null,
        avatarUrl: item.avatarUrl,
        relationship: relationships.get(item.id) ?? 'none',
      })),
      total: page.total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async relationshipMap(
    viewerId: string,
    otherIds: readonly string[],
  ): Promise<Map<string, RelationshipStatus>> {
    const result = new Map<string, RelationshipStatus>();
    if (otherIds.length === 0) {
      return result;
    }

    const [friendships, outgoing, incoming] = await Promise.all([
      this.prisma.friendship.findMany({
        where: {
          OR: [
            { userLowId: viewerId, userHighId: { in: [...otherIds] } },
            { userHighId: viewerId, userLowId: { in: [...otherIds] } },
          ],
        },
      }),
      this.prisma.friendRequest.findMany({
        where: {
          requesterId: viewerId,
          recipientId: { in: [...otherIds] },
          status: 'PENDING',
        },
      }),
      this.prisma.friendRequest.findMany({
        where: {
          recipientId: viewerId,
          requesterId: { in: [...otherIds] },
          status: 'PENDING',
        },
      }),
    ]);

    for (const id of otherIds) {
      result.set(id, 'none');
    }
    for (const row of outgoing) {
      result.set(row.recipientId, 'outgoing_pending');
    }
    for (const row of incoming) {
      result.set(row.requesterId, 'incoming_pending');
    }
    for (const row of friendships) {
      const other = row.userLowId === viewerId ? row.userHighId : row.userLowId;
      result.set(other, 'friends');
    }
    return result;
  }

  private async listRequests(
    userId: string,
    direction: 'incoming' | 'outgoing',
    query: PaginationQuery,
    authorization: string,
  ): Promise<PaginatedFriendRequestsDto> {
    const hidden = await this.blocks.hiddenPeerIds(userId);
    const where = {
      status: 'PENDING' as FriendRequestStatus,
      ...(direction === 'incoming'
        ? { recipientId: userId }
        : { requesterId: userId }),
      ...(hidden.length > 0
        ? direction === 'incoming'
          ? { requesterId: { notIn: hidden } }
          : { recipientId: { notIn: hidden } }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.friendRequest.count({ where }),
      this.prisma.friendRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: query.offset,
        take: query.limit,
      }),
    ]);

    const ids = rows.map((row) =>
      direction === 'incoming' ? row.requesterId : row.recipientId,
    );
    const profiles = await this.users.getProfilesBatch(ids, authorization);
    const items: FriendRequestItemDto[] = rows.map((row, index) => {
      const otherId = ids[index]!;
      const profile = profiles.get(otherId);
      return {
        id: row.id,
        status: 'PENDING',
        createdAt: row.createdAt.toISOString(),
        user: profile ? toRelationshipUser(profile) : fallbackUser(otherId),
      };
    });
    return { items, total, limit: query.limit, offset: query.offset };
  }

  private async resolveTarget(
    dto: SendFriendRequestDto,
    authorization: string,
  ): Promise<PublicUserProfile> {
    try {
      if (dto.userId !== undefined) {
        return await this.users.getProfile(dto.userId, authorization);
      }
      return await this.users.getProfileByLibrisId(dto.librisId!, authorization);
    } catch (error) {
      if (error instanceof UserServiceError && error.code === 'NOT_FOUND') {
        throw new NotFoundException('User not found');
      }
      throw error;
    }
  }

  private async requireProfile(
    userId: string,
    authorization: string,
  ): Promise<PublicUserProfile> {
    try {
      return await this.users.getProfile(userId, authorization);
    } catch (error) {
      if (error instanceof UserServiceError && error.code === 'NOT_FOUND') {
        throw new NotFoundException('User not found');
      }
      throw error;
    }
  }

  /**
   * Blocking must remain possible after the other user has already blocked
   * the caller, even though User Service then hides the profile.
   */
  private async requireBlockableTarget(
    actorId: string,
    targetId: string,
    authorization: string,
  ): Promise<void> {
    try {
      await this.users.getProfile(targetId, authorization);
      return;
    } catch (error) {
      if (!(error instanceof UserServiceError && error.code === 'NOT_FOUND')) {
        throw error;
      }
    }

    const reverse = await this.prisma.userBlock.findUnique({
      where: {
        blockerId_blockedId: { blockerId: targetId, blockedId: actorId },
      },
      select: { id: true },
    });
    if (reverse !== null) {
      return;
    }
    throw new NotFoundException('User not found');
  }

  private async requireVisibleProfile(
    viewerId: string,
    otherId: string,
    authorization: string,
  ): Promise<PublicUserProfile> {
    if (await this.blocks.isHiddenPair(viewerId, otherId)) {
      throw new NotFoundException('User not found');
    }
    return this.requireProfile(otherId, authorization);
  }

  private async readPairState(
    tx: Prisma.TransactionClient,
    a: string,
    b: string,
  ) {
    const pair = canonicalPair(a, b);
    const [blocked, friendship, outgoingPending, incomingPending] =
      await Promise.all([
        tx.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: a, blockedId: b },
              { blockerId: b, blockedId: a },
            ],
          },
        }),
        tx.friendship.findUnique({
          where: {
            userLowId_userHighId: {
              userLowId: pair.low,
              userHighId: pair.high,
            },
          },
        }),
        tx.friendRequest.findFirst({
          where: { requesterId: a, recipientId: b, status: 'PENDING' },
        }),
        tx.friendRequest.findFirst({
          where: { requesterId: b, recipientId: a, status: 'PENDING' },
        }),
      ]);

    return {
      blocked: blocked !== null,
      friendship,
      outgoingPending,
      incomingPending,
    };
  }

  private async acceptLocked(
    tx: Prisma.TransactionClient,
    request: {
      id: string;
      requesterId: string;
      recipientId: string;
    },
    actorId: string,
  ): Promise<{ requestId: string; friendshipId: string }> {
    const pair = canonicalPair(request.requesterId, request.recipientId);
    await tx.friendRequest.update({
      where: { id: request.id },
      data: { status: 'ACCEPTED', respondedAt: new Date() },
    });

    await tx.friendRequest.updateMany({
      where: {
        requesterId: request.recipientId,
        recipientId: request.requesterId,
        status: 'PENDING',
      },
      data: { status: 'CANCELLED', respondedAt: new Date() },
    });

    let friendship = await tx.friendship.findUnique({
      where: {
        userLowId_userHighId: {
          userLowId: pair.low,
          userHighId: pair.high,
        },
      },
    });
    if (friendship === null) {
      try {
        friendship = await tx.friendship.create({
          data: { userLowId: pair.low, userHighId: pair.high },
        });
      } catch (error) {
        if (!isUniqueConstraintViolation(error)) {
          throw error;
        }
        friendship = await tx.friendship.findUniqueOrThrow({
          where: {
            userLowId_userHighId: {
              userLowId: pair.low,
              userHighId: pair.high,
            },
          },
        });
      }
    }

    await this.outbox.enqueue(
      tx,
      toFriendRequestAcceptedOutboxEvent({
        requestId: request.id,
        requesterId: request.requesterId,
        recipientId: actorId,
        friendshipId: friendship.id,
      }),
    );

    return { requestId: request.id, friendshipId: friendship.id };
  }

  private async teardownBlockedPair(
    tx: Prisma.TransactionClient,
    a: string,
    b: string,
  ): Promise<void> {
    const pair = canonicalPair(a, b);
    const friendship = await tx.friendship.findUnique({
      where: {
        userLowId_userHighId: {
          userLowId: pair.low,
          userHighId: pair.high,
        },
      },
    });
    if (friendship !== null) {
      await tx.friendship.delete({ where: { id: friendship.id } });
    }

    const now = new Date();
    await tx.friendRequest.updateMany({
      where: {
        status: 'PENDING',
        OR: [
          { requesterId: a, recipientId: b },
          { requesterId: b, recipientId: a },
        ],
      },
      data: { status: 'CANCELLED', respondedAt: now },
    });

    const follows = await tx.follow.findMany({
      where: {
        OR: [
          { followerId: a, followingId: b },
          { followerId: b, followingId: a },
        ],
      },
    });
    for (const edge of follows) {
      await tx.follow.delete({ where: { id: edge.id } });
      await this.outbox.enqueue(
        tx,
        toUserUnfollowedOutboxEvent({
          followId: edge.id,
          followerId: edge.followerId,
          followingId: edge.followingId,
        }),
      );
    }
  }

  private sendBody(
    target: PublicUserProfile,
    outcome: SendFriendRequestResponse['outcome'],
    status: SendFriendRequestResponse['status'],
    requestId: string | null,
    friendshipId: string | null,
  ): SendFriendRequestResponse {
    return {
      requestId,
      status,
      outcome,
      friendshipId,
      user: toRelationshipUser(target),
    };
  }
}

function toRelationshipUser(profile: PublicUserProfile): RelationshipUserDto {
  return {
    id: profile.id,
    librisId: profile.librisId ?? null,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
  };
}

function fallbackUser(id: string): RelationshipUserDto {
  return {
    id,
    librisId: null,
    displayName: 'Unknown reader',
    avatarUrl: null,
  };
}
