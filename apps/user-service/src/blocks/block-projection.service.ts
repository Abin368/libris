import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  PermanentEventError,
  USER_BLOCKED_ROUTING_KEY,
  USER_UNBLOCKED_ROUTING_KEY,
  type BlockConsumerRoutingKey,
  type UserBlockLifecycleV1Payload,
} from '../events/block-events.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class BlockProjectionService {
  private readonly logger = new Logger(BlockProjectionService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async isHiddenPair(viewerId: string, otherId: string): Promise<boolean> {
    if (viewerId === otherId) {
      return false;
    }
    const row = await this.prisma.userBlockEdge.findFirst({
      where: {
        active: true,
        OR: [
          { blockerId: viewerId, blockedId: otherId },
          { blockerId: otherId, blockedId: viewerId },
        ],
      },
      select: { id: true },
    });
    return row !== null;
  }

  async hiddenIdsAmong(
    viewerId: string,
    ids: readonly string[],
  ): Promise<Set<string>> {
    const unique = [...new Set(ids.filter((id) => id !== viewerId))];
    if (unique.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.userBlockEdge.findMany({
      where: {
        active: true,
        OR: [
          { blockerId: viewerId, blockedId: { in: unique } },
          { blockedId: viewerId, blockerId: { in: unique } },
        ],
      },
      select: { blockerId: true, blockedId: true },
    });
    const hidden = new Set<string>();
    for (const row of rows) {
      hidden.add(row.blockerId === viewerId ? row.blockedId : row.blockerId);
    }
    return hidden;
  }

  async hiddenPeerIds(viewerId: string): Promise<string[]> {
    const rows = await this.prisma.userBlockEdge.findMany({
      where: {
        active: true,
        OR: [{ blockerId: viewerId }, { blockedId: viewerId }],
      },
      select: { blockerId: true, blockedId: true },
    });
    return rows.map((row) =>
      row.blockerId === viewerId ? row.blockedId : row.blockerId,
    );
  }

  async applyBlockEvent(
    routingKey: BlockConsumerRoutingKey,
    payload: UserBlockLifecycleV1Payload,
    eventId: string,
  ): Promise<void> {
    const parsed = parseBlockPayload(payload, eventId);
    const active = routingKey === USER_BLOCKED_ROUTING_KEY;

    await this.prisma.$transaction(async (tx) => {
      const already = await tx.processedBlockEvent.findUnique({
        where: { eventId: parsed.eventId },
      });
      if (already !== null) {
        return;
      }

      const existing = await tx.userBlockEdge.findUnique({
        where: {
          blockerId_blockedId: {
            blockerId: parsed.blockerId,
            blockedId: parsed.blockedId,
          },
        },
      });

      if (existing === null) {
        await tx.userBlockEdge.create({
          data: {
            blockerId: parsed.blockerId,
            blockedId: parsed.blockedId,
            active,
            lastEventAt: parsed.occurredAt,
          },
        });
      } else if (existing.lastEventAt <= parsed.occurredAt) {
        await tx.userBlockEdge.update({
          where: { id: existing.id },
          data: { active, lastEventAt: parsed.occurredAt },
        });
      } else {
        this.logger.debug(
          `Ignoring stale ${routingKey} for ${parsed.blockerId}->${parsed.blockedId}`,
        );
      }

      try {
        await tx.processedBlockEvent.create({
          data: {
            eventId: parsed.eventId,
            eventType: routingKey,
            occurredAt: parsed.occurredAt,
          },
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          return;
        }
        throw error;
      }
    });
  }
}

function parseBlockPayload(
  payload: UserBlockLifecycleV1Payload,
  eventId: string,
): {
  eventId: string;
  blockerId: string;
  blockedId: string;
  occurredAt: Date;
} {
  if (!UUID_PATTERN.test(eventId)) {
    throw new PermanentEventError('invalid block eventId');
  }
  if (
    payload.eventType !== USER_BLOCKED_ROUTING_KEY &&
    payload.eventType !== USER_UNBLOCKED_ROUTING_KEY
  ) {
    throw new PermanentEventError('block eventType mismatch');
  }
  if (payload.eventVersion !== 1) {
    throw new PermanentEventError('unsupported block event version');
  }
  if (
    !UUID_PATTERN.test(payload.blockerId) ||
    !UUID_PATTERN.test(payload.blockedId) ||
    payload.blockerId === payload.blockedId
  ) {
    throw new PermanentEventError('invalid block identities');
  }
  const occurredAt = new Date(payload.occurredAt);
  if (Number.isNaN(occurredAt.getTime())) {
    throw new PermanentEventError('invalid block occurredAt');
  }
  return {
    eventId,
    blockerId: payload.blockerId,
    blockedId: payload.blockedId,
    occurredAt,
  };
}
