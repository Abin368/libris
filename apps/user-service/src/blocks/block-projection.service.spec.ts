import { BlockProjectionService } from './block-projection.service.js';
import { USER_BLOCKED_ROUTING_KEY } from '../events/block-events.js';

const EVENT = '0192f5a0-0000-7000-8000-000000000099';
const A = '0192f5a0-0000-7000-8000-000000000001';
const B = '0192f5a0-0000-7000-8000-000000000002';

describe('BlockProjectionService', () => {
  it('applies a block event once and hides the pair either way', async () => {
    const edges: Array<{
      id: string;
      blockerId: string;
      blockedId: string;
      active: boolean;
      lastEventAt: Date;
    }> = [];
    const processed = new Set<string>();
    const prisma = {
      userBlockEdge: {
        findFirst: vi.fn(async ({ where }: { where: { OR: Array<{ blockerId: string; blockedId: string }> } }) =>
          edges.find(
            (row) =>
              row.active &&
              where.OR.some(
                (clause) =>
                  row.blockerId === clause.blockerId &&
                  row.blockedId === clause.blockedId,
              ),
          ) ?? null,
        ),
        findUnique: vi.fn(async () => edges[0] ?? null),
        create: vi.fn(async ({ data }: { data: (typeof edges)[0] }) => {
          const row = { ...data, id: 'edge-1' };
          edges.push(row);
          return row;
        }),
        update: vi.fn(),
      },
      processedBlockEvent: {
        findUnique: vi.fn(async ({ where }: { where: { eventId: string } }) =>
          processed.has(where.eventId) ? { eventId: where.eventId } : null,
        ),
        create: vi.fn(async ({ data }: { data: { eventId: string } }) => {
          processed.add(data.eventId);
        }),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      ),
    };

    const service = new BlockProjectionService(prisma as never);
    const payload = {
      eventId: EVENT,
      eventType: USER_BLOCKED_ROUTING_KEY,
      eventVersion: 1,
      occurredAt: '2026-12-17T00:00:00.000Z',
      producer: 'social-service',
      aggregateType: 'UserBlock',
      aggregateId: '0192f5a0-0000-7000-8000-000000000010',
      userId: A,
      blockerId: A,
      blockedId: B,
    };

    await service.applyBlockEvent(USER_BLOCKED_ROUTING_KEY, payload, EVENT);
    await service.applyBlockEvent(USER_BLOCKED_ROUTING_KEY, payload, EVENT);

    expect(edges).toHaveLength(1);
    expect(await service.isHiddenPair(A, B)).toBe(true);
    expect(await service.isHiddenPair(B, A)).toBe(true);
    expect(prisma.processedBlockEvent.create).toHaveBeenCalledTimes(1);
  });
});
