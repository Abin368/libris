import type { Prisma } from '../generated/prisma/client.js';

type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

interface CountRow {
  activityId: string;
  count: number | bigint;
}

/**
 * Like counts per activity, excluding likes from users who have a block in
 * either direction with the viewer or with the activity owner. Comment counts
 * and listings apply the same rule.
 */
export async function countVisibleLikes(
  client: RawClient,
  viewerId: string,
  activityIds: readonly string[],
): Promise<Map<string, number>> {
  if (activityIds.length === 0) {
    return new Map();
  }
  const rows = await client.$queryRaw<CountRow[]>`
    SELECT l.activity_id AS "activityId", COUNT(*)::int AS "count"
    FROM activity_likes l
    JOIN activities a ON a.id = l.activity_id
    WHERE l.activity_id = ANY(${[...activityIds]}::uuid[])
      AND NOT EXISTS (
        SELECT 1 FROM user_blocks b
        WHERE (b.blocker_id = l.user_id AND b.blocked_id IN (a.actor_id, ${viewerId}::uuid))
           OR (b.blocked_id = l.user_id AND b.blocker_id IN (a.actor_id, ${viewerId}::uuid))
      )
    GROUP BY l.activity_id`;
  return toCountMap(rows);
}

/** Comment counts per activity under the same visibility rule as likes. */
export async function countVisibleComments(
  client: RawClient,
  viewerId: string,
  activityIds: readonly string[],
): Promise<Map<string, number>> {
  if (activityIds.length === 0) {
    return new Map();
  }
  const rows = await client.$queryRaw<CountRow[]>`
    SELECT c.activity_id AS "activityId", COUNT(*)::int AS "count"
    FROM activity_comments c
    JOIN activities a ON a.id = c.activity_id
    WHERE c.activity_id = ANY(${[...activityIds]}::uuid[])
      AND NOT EXISTS (
        SELECT 1 FROM user_blocks b
        WHERE (b.blocker_id = c.author_id AND b.blocked_id IN (a.actor_id, ${viewerId}::uuid))
           OR (b.blocked_id = c.author_id AND b.blocker_id IN (a.actor_id, ${viewerId}::uuid))
      )
    GROUP BY c.activity_id`;
  return toCountMap(rows);
}

function toCountMap(rows: readonly CountRow[]): Map<string, number> {
  return new Map(rows.map((row) => [row.activityId, Number(row.count)]));
}
