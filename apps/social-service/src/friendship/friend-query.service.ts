import { Inject, Injectable } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canonicalPair } from './pair.js';

type FriendshipReader = Pick<Prisma.TransactionClient, 'friendship'>;

/** Read-only friendship lookups used by the friend feed and engagement checks. */
@Injectable()
export class FriendQueryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async friendIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.friendship.findMany({
      where: { OR: [{ userLowId: userId }, { userHighId: userId }] },
      select: { userLowId: true, userHighId: true },
    });
    return rows.map((row) =>
      row.userLowId === userId ? row.userHighId : row.userLowId,
    );
  }

  async friendIdsAmong(
    userId: string,
    ids: readonly string[],
  ): Promise<Set<string>> {
    const others = [...new Set(ids.filter((id) => id !== userId))];
    if (others.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.friendship.findMany({
      where: {
        OR: [
          { userLowId: userId, userHighId: { in: others } },
          { userHighId: userId, userLowId: { in: others } },
        ],
      },
      select: { userLowId: true, userHighId: true },
    });
    return new Set(
      rows.map((row) =>
        row.userLowId === userId ? row.userHighId : row.userLowId,
      ),
    );
  }

  async areFriends(
    a: string,
    b: string,
    client: FriendshipReader = this.prisma,
  ): Promise<boolean> {
    if (a === b) {
      return false;
    }
    const pair = canonicalPair(a, b);
    const row = await client.friendship.findUnique({
      where: {
        userLowId_userHighId: { userLowId: pair.low, userHighId: pair.high },
      },
      select: { id: true },
    });
    return row !== null;
  }
}
