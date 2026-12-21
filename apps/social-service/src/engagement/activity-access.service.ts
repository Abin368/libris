import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import type { Activity, Prisma } from '../generated/prisma/client.js';
import { FriendQueryService } from '../friendship/friend-query.service.js';
import { acquirePairLock } from '../friendship/pair.js';
import { PrismaService } from '../prisma/prisma.service.js';

type AccessReader = Pick<
  Prisma.TransactionClient,
  'activity' | 'friendship' | 'userBlock'
>;

/**
 * Friend-only activity access. The actor can always reach their own
 * activity; anyone else must be an accepted friend with no block in either
 * direction. Every denial is a 404 so activity IDs cannot be probed.
 */
@Injectable()
export class ActivityAccessService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FriendQueryService) private readonly friends: FriendQueryService,
  ) {}

  /** Read path (activity detail, comment listing). */
  async requireVisible(viewerId: string, activityId: string): Promise<Activity> {
    return this.check(this.prisma, viewerId, activityId);
  }

  /**
   * Mutation path. Takes the same pair lock as block/unfriend so a like or
   * comment cannot commit after the relationship that allowed it is removed,
   * then share-locks the activity row and re-reads it so a concurrent soft
   * delete either commits first (and is seen) or waits for this write.
   */
  async requireEngageableLocked(
    tx: Prisma.TransactionClient,
    viewerId: string,
    activityId: string,
  ): Promise<Activity> {
    const initial = await this.findLive(tx, activityId);
    if (initial.actorId !== viewerId) {
      await acquirePairLock(tx, viewerId, initial.actorId);
    }
    await tx.$queryRaw`SELECT id FROM activities WHERE id = ${activityId}::uuid FOR SHARE`;
    const activity = await this.findLive(tx, activityId);
    if (activity.actorId !== initial.actorId) {
      throw notFound();
    }
    return this.check(tx, viewerId, activityId, activity);
  }

  private async check(
    client: AccessReader,
    viewerId: string,
    activityId: string,
    known?: Activity,
  ): Promise<Activity> {
    const activity = known ?? (await this.findLive(client, activityId));
    if (activity.actorId === viewerId) {
      return activity;
    }
    const block = await client.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: viewerId, blockedId: activity.actorId },
          { blockerId: activity.actorId, blockedId: viewerId },
        ],
      },
      select: { id: true },
    });
    if (block !== null) {
      throw notFound();
    }
    if (!(await this.friends.areFriends(viewerId, activity.actorId, client))) {
      throw notFound();
    }
    return activity;
  }

  private async findLive(
    client: AccessReader,
    activityId: string,
  ): Promise<Activity> {
    const activity = await client.activity.findUnique({
      where: { id: activityId },
    });
    if (activity === null || activity.deletedAt !== null) {
      throw notFound();
    }
    return activity;
  }
}

function notFound(): NotFoundException {
  return new NotFoundException('Activity not found');
}
