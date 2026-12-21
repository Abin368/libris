import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class BlockQueryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async isHiddenPair(viewerId: string, otherId: string): Promise<boolean> {
    if (viewerId === otherId) {
      return false;
    }
    const row = await this.prisma.userBlock.findFirst({
      where: {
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

    const rows = await this.prisma.userBlock.findMany({
      where: {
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
    const rows = await this.prisma.userBlock.findMany({
      where: {
        OR: [{ blockerId: viewerId }, { blockedId: viewerId }],
      },
      select: { blockerId: true, blockedId: true },
    });
    return rows.map((row) =>
      row.blockerId === viewerId ? row.blockedId : row.blockerId,
    );
  }
}
