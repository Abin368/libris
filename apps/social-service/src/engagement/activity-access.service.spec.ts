import { NotFoundException } from '@nestjs/common';

import { FriendQueryService } from '../friendship/friend-query.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ActivityAccessService } from './activity-access.service.js';

const OWNER = '0192f5a0-0000-7000-8000-000000000001';
const FRIEND = '0192f5a0-0000-7000-8000-000000000002';
const STRANGER = '0192f5a0-0000-7000-8000-000000000003';
const ACTIVITY = '0192f5a0-0000-7000-8000-0000000000a1';

function makeClient() {
  return {
    $executeRaw: vi.fn().mockResolvedValue(0),
    $queryRaw: vi.fn().mockResolvedValue([{ id: ACTIVITY }]),
    activity: {
      findUnique: vi.fn().mockResolvedValue({
        id: ACTIVITY,
        actorId: OWNER,
        deletedAt: null,
      }),
    },
    friendship: { findUnique: vi.fn().mockResolvedValue(null) },
    userBlock: { findFirst: vi.fn().mockResolvedValue(null) },
  };
}

describe('ActivityAccessService', () => {
  let client: ReturnType<typeof makeClient>;
  let service: ActivityAccessService;

  beforeEach(() => {
    client = makeClient();
    const prisma = client as unknown as PrismaService;
    service = new ActivityAccessService(prisma, new FriendQueryService(prisma));
  });

  it('lets the actor reach their own activity', async () => {
    await expect(service.requireVisible(OWNER, ACTIVITY)).resolves.toMatchObject({
      id: ACTIVITY,
    });
    expect(client.friendship.findUnique).not.toHaveBeenCalled();
  });

  it('lets an accepted friend reach the activity', async () => {
    client.friendship.findUnique.mockResolvedValue({ id: 'f1' });
    await expect(service.requireVisible(FRIEND, ACTIVITY)).resolves.toBeTruthy();
  });

  it('hides the activity from non-friends with a 404', async () => {
    await expect(service.requireVisible(STRANGER, ACTIVITY)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('hides the activity when either side has blocked the other', async () => {
    client.friendship.findUnique.mockResolvedValue({ id: 'f1' });
    client.userBlock.findFirst.mockResolvedValue({ id: 'b1' });

    await expect(service.requireVisible(FRIEND, ACTIVITY)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(client.userBlock.findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { blockerId: FRIEND, blockedId: OWNER },
          { blockerId: OWNER, blockedId: FRIEND },
        ],
      },
      select: { id: true },
    });
  });

  it('treats soft-deleted and unknown activities as not found', async () => {
    client.activity.findUnique.mockResolvedValueOnce({
      id: ACTIVITY,
      actorId: OWNER,
      deletedAt: new Date(),
    });
    await expect(service.requireVisible(OWNER, ACTIVITY)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    client.activity.findUnique.mockResolvedValueOnce(null);
    await expect(service.requireVisible(OWNER, ACTIVITY)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('takes the pair lock before checking a friend mutation', async () => {
    client.friendship.findUnique.mockResolvedValue({ id: 'f1' });
    await service.requireEngageableLocked(client as never, FRIEND, ACTIVITY);

    expect(client.$executeRaw).toHaveBeenCalledTimes(1);
    const lockOrder = client.$executeRaw.mock.invocationCallOrder[0]!;
    const friendCheckOrder =
      client.friendship.findUnique.mock.invocationCallOrder[0]!;
    expect(lockOrder).toBeLessThan(friendCheckOrder);
  });

  it('does not take the pair lock for the actor acting on their own activity', async () => {
    await service.requireEngageableLocked(client as never, OWNER, ACTIVITY);
    expect(client.$executeRaw).not.toHaveBeenCalled();
    expect(client.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('share-locks and re-reads the activity after the pair lock', async () => {
    client.friendship.findUnique.mockResolvedValue({ id: 'f1' });
    await service.requireEngageableLocked(client as never, FRIEND, ACTIVITY);

    const [strings, id] = client.$queryRaw.mock.calls[0]! as [
      TemplateStringsArray,
      string,
    ];
    expect(strings.join('?')).toContain('FOR SHARE');
    expect(id).toBe(ACTIVITY);
    const pairLock = client.$executeRaw.mock.invocationCallOrder[0]!;
    const rowLock = client.$queryRaw.mock.invocationCallOrder[0]!;
    const reRead = client.activity.findUnique.mock.invocationCallOrder[1]!;
    expect(pairLock).toBeLessThan(rowLock);
    expect(rowLock).toBeLessThan(reRead);
  });

  it('rejects an activity soft-deleted while waiting for the locks', async () => {
    client.friendship.findUnique.mockResolvedValue({ id: 'f1' });
    client.activity.findUnique
      .mockResolvedValueOnce({ id: ACTIVITY, actorId: OWNER, deletedAt: null })
      .mockResolvedValueOnce({
        id: ACTIVITY,
        actorId: OWNER,
        deletedAt: new Date(),
      });

    await expect(
      service.requireEngageableLocked(client as never, FRIEND, ACTIVITY),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('racing block / unfriend (modelled pair lock)', () => {
    /**
     * Models the shared pg advisory lock: whoever takes it first runs to
     * completion before the other proceeds, as in friendship.service.
     */
    function pairLock() {
      let tail = Promise.resolve();
      return {
        async run<T>(fn: () => Promise<T>): Promise<T> {
          const previous = tail;
          let release!: () => void;
          tail = new Promise<void>((resolve) => {
            release = resolve;
          });
          await previous;
          try {
            return await fn();
          } finally {
            release();
          }
        },
      };
    }

    it('a like that waits behind a committed block or unfriend is denied', async () => {
      const lock = pairLock();
      let friendship: { id: string } | null = { id: 'f1' };
      client.friendship.findUnique.mockImplementation(async () => friendship);

      let releaseLikeLock!: () => void;
      const likeMayLock = new Promise<void>((resolve) => {
        releaseLikeLock = resolve;
      });
      client.$executeRaw.mockImplementation(async () => {
        await likeMayLock;
        return lock.run(async () => 0);
      });

      const unfriend = lock.run(async () => {
        friendship = null;
      });
      const like = service.requireEngageableLocked(
        client as never,
        FRIEND,
        ACTIVITY,
      );
      releaseLikeLock();

      await unfriend;
      await expect(like).rejects.toBeInstanceOf(NotFoundException);
    });

    it('a like that holds the lock first is checked against the live friendship', async () => {
      client.friendship.findUnique.mockResolvedValue({ id: 'f1' });
      await expect(
        service.requireEngageableLocked(client as never, FRIEND, ACTIVITY),
      ).resolves.toMatchObject({ id: ACTIVITY });
      expect(client.userBlock.findFirst.mock.invocationCallOrder[0]!).toBeGreaterThan(
        client.$executeRaw.mock.invocationCallOrder[0]!,
      );
    });
  });
});
