import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlockQueryService } from '../friendship/block-query.service.js';
import { UserServiceClient } from '../user-service/user-service.client.js';
import { UserServiceError } from '../user-service/user-service.errors.js';
import type {
  FollowCountsDto,
  MyFollowingDto,
  PaginatedFollowListDto,
} from '../social/dto/social-response.dto.js';
import { toActorDto } from '../social/dto/social-response.dto.js';
import type { PaginationQuery } from '../social/dto/social-params.dto.js';
import { acquirePairLock } from '../friendship/pair.js';
import { toUserFollowedOutboxEvent } from './events/user-followed.event.js';
import { toUserUnfollowedOutboxEvent } from './events/user-unfollowed.event.js';

@Injectable()
export class FollowService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UserServiceClient) private readonly users: UserServiceClient,
    @Inject(OutboxWriterService) private readonly outbox: OutboxWriterService,
    @Inject(BlockQueryService) private readonly blocks: BlockQueryService,
  ) {}

  async follow(
    followerId: string,
    followingId: string,
    authorization: string,
  ): Promise<{ created: boolean }> {
    if (followerId === followingId) {
      throw new BadRequestException('Cannot follow yourself');
    }

    try {
      await this.users.getProfile(followingId, authorization);
    } catch (error) {
      if (error instanceof UserServiceError && error.code === 'NOT_FOUND') {
        throw new NotFoundException('User not found');
      }
      throw error;
    }

    if (await this.blocks.isHiddenPair(followerId, followingId)) {
      throw new NotFoundException('User not found');
    }

    const existing = await this.prisma.follow.findUnique({
      where: {
        followerId_followingId: { followerId, followingId },
      },
    });
    if (existing !== null) {
      return { created: false };
    }

    let created = true;
    await this.prisma.$transaction(async (tx) => {
      await acquirePairLock(tx, followerId, followingId);
      if (await this.blocks.isHiddenPair(followerId, followingId)) {
        throw new NotFoundException('User not found');
      }
      const current = await tx.follow.findUnique({
        where: {
          followerId_followingId: { followerId, followingId },
        },
      });
      if (current !== null) {
        created = false;
        return;
      }
      try {
        const row = await tx.follow.create({
          data: { followerId, followingId },
        });
        await this.outbox.enqueue(
          tx,
          toUserFollowedOutboxEvent({
            followId: row.id,
            followerId,
            followingId,
          }),
        );
      } catch (error) {
        if (isUniqueConstraintViolation(error)) {
          created = false;
          return;
        }
        throw error;
      }
    });
    return { created };
  }

  async unfollow(followerId: string, followingId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await acquirePairLock(tx, followerId, followingId);
      const existing = await tx.follow.findUnique({
        where: {
          followerId_followingId: { followerId, followingId },
        },
      });
      if (existing === null) {
        return;
      }

      await tx.follow.delete({ where: { id: existing.id } });
      await this.outbox.enqueue(
        tx,
        toUserUnfollowedOutboxEvent({
          followId: existing.id,
          followerId,
          followingId,
        }),
      );
    });
  }

  async listFollowers(
    userId: string,
    query: PaginationQuery,
    authorization: string,
    viewerId: string,
  ): Promise<PaginatedFollowListDto> {
    await this.assertListVisible(viewerId, userId);
    const hidden = await this.blocks.hiddenPeerIds(viewerId);
    const where = {
      followingId: userId,
      ...(hidden.length > 0 ? { followerId: { notIn: hidden } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.follow.count({ where }),
      this.prisma.follow.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: query.offset,
        take: query.limit,
        select: { followerId: true },
      }),
    ]);

    const ids = rows.map((r) => r.followerId);
    const profiles = await this.users.getProfilesBatch(ids, authorization);

    return {
      items: ids.map((id) => {
        const profile = profiles.get(id);
        return {
          userId: id,
          profile: profile
            ? toActorDto(profile)
            : { id, displayName: 'Unknown reader', avatarUrl: null },
        };
      }),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async listFollowing(
    userId: string,
    query: PaginationQuery,
    authorization: string,
    viewerId: string,
  ): Promise<PaginatedFollowListDto> {
    await this.assertListVisible(viewerId, userId);
    const hidden = await this.blocks.hiddenPeerIds(viewerId);
    const where = {
      followerId: userId,
      ...(hidden.length > 0 ? { followingId: { notIn: hidden } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.follow.count({ where }),
      this.prisma.follow.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: query.offset,
        take: query.limit,
        select: { followingId: true },
      }),
    ]);

    const ids = rows.map((r) => r.followingId);
    const profiles = await this.users.getProfilesBatch(ids, authorization);

    return {
      items: ids.map((id) => {
        const profile = profiles.get(id);
        return {
          userId: id,
          profile: profile
            ? toActorDto(profile)
            : { id, displayName: 'Unknown reader', avatarUrl: null },
        };
      }),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async myFollowing(
    userId: string,
    authorization: string,
  ): Promise<MyFollowingDto> {
    const hidden = await this.blocks.hiddenPeerIds(userId);
    const rows = await this.prisma.follow.findMany({
      where: {
        followerId: userId,
        ...(hidden.length > 0 ? { followingId: { notIn: hidden } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: { followingId: true },
    });
    const ids = rows.map((r) => r.followingId);
    const profiles = await this.users.getProfilesBatch(ids, authorization);
    return {
      following: ids.map((id) => {
        const profile = profiles.get(id);
        return profile
          ? toActorDto(profile)
          : { id, displayName: 'Unknown reader', avatarUrl: null };
      }),
    };
  }

  async myCounts(userId: string): Promise<FollowCountsDto> {
    const [followers, following] = await Promise.all([
      this.prisma.follow.count({ where: { followingId: userId } }),
      this.prisma.follow.count({ where: { followerId: userId } }),
    ]);
    return { followers, following };
  }

  /** Actor IDs visible in the authenticated user's feed (self + followed). */
  async feedActorIds(viewerId: string): Promise<string[]> {
    const follows = await this.prisma.follow.findMany({
      where: { followerId: viewerId },
      select: { followingId: true },
    });
    const hidden = await this.blocks.hiddenIdsAmong(
      viewerId,
      follows.map((f) => f.followingId),
    );
    return [
      viewerId,
      ...follows
        .map((f) => f.followingId)
        .filter((id) => !hidden.has(id)),
    ];
  }

  private async assertListVisible(
    viewerId: string,
    profileUserId: string,
  ): Promise<void> {
    if (viewerId === profileUserId) {
      return;
    }
    if (await this.blocks.isHiddenPair(viewerId, profileUserId)) {
      throw new NotFoundException('User not found');
    }
  }
}

function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
