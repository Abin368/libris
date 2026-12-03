import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  PermanentEventError,
  USER_FOLLOWED_ROUTING_KEY,
  USER_UNFOLLOWED_ROUTING_KEY,
  type LibrisDomainEventPayload,
} from '../events/notification-events.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class FollowProjectionService {
  private readonly logger = new Logger(FollowProjectionService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async listFollowerIds(followingId: string): Promise<string[]> {
    const rows = await this.prisma.followEdge.findMany({
      where: { followingId, active: true },
      select: { followerId: true },
    });
    return rows.map((row) => row.followerId);
  }

  async applyFollowEvent(
    routingKey:
      | typeof USER_FOLLOWED_ROUTING_KEY
      | typeof USER_UNFOLLOWED_ROUTING_KEY,
    payload: LibrisDomainEventPayload,
    eventId: string,
  ): Promise<void> {
    const followerId = payload.followerId ?? payload.userId;
    const followingId = payload.followingId;

    if (
      typeof followerId !== 'string' ||
      typeof followingId !== 'string' ||
      followerId === followingId
    ) {
      throw new PermanentEventError('invalid follow payload identities');
    }

    const occurredAt = parseOccurredAt(payload.occurredAt);

    try {
      await this.prisma.$transaction(async (tx) => {
        const already = await tx.processedFollowEvent.findUnique({
          where: { eventId },
        });
        if (already !== null) {
          return;
        }

        const existing = await tx.followEdge.findUnique({
          where: {
            followerId_followingId: { followerId, followingId },
          },
        });

        if (routingKey === USER_FOLLOWED_ROUTING_KEY) {
          if (existing === null) {
            await tx.followEdge.create({
              data: {
                followerId,
                followingId,
                active: true,
                lastEventAt: occurredAt,
              },
            });
          } else if (existing.lastEventAt <= occurredAt) {
            await tx.followEdge.update({
              where: { id: existing.id },
              data: { active: true, lastEventAt: occurredAt },
            });
          } else {
            this.logger.debug(
              `Ignoring stale UserFollowed for ${followerId}->${followingId}`,
            );
          }
        } else if (existing === null) {
          // Unfollow arrived first: store inactive tombstone so a later-delivered
          // older follow cannot recreate an active edge.
          await tx.followEdge.create({
            data: {
              followerId,
              followingId,
              active: false,
              lastEventAt: occurredAt,
            },
          });
        } else if (existing.lastEventAt <= occurredAt) {
          await tx.followEdge.update({
            where: { id: existing.id },
            data: { active: false, lastEventAt: occurredAt },
          });
        } else {
          this.logger.debug(
            `Ignoring stale UserUnfollowed for ${followerId}->${followingId}`,
          );
        }

        await tx.processedFollowEvent.create({
          data: {
            eventId,
            eventType: routingKey,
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
}

function parseOccurredAt(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new PermanentEventError('invalid occurredAt');
  }
  return date;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
