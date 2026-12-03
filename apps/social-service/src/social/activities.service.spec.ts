import { Prisma } from '../generated/prisma/client.js';

import type { BookCatalogClient } from '../book-catalog/book-catalog.client.js';
import { BOOK_ADDED_TO_LIBRARY_ROUTING_KEY } from '../events/activity-events.js';
import type { FollowService } from '../follow/follow.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { UserServiceClient } from '../user-service/user-service.client.js';
import { ActivitiesService } from './activities.service.js';

const basePayload = {
  eventId: '0192f5a0-0000-7000-8000-000000000010',
  eventType: BOOK_ADDED_TO_LIBRARY_ROUTING_KEY,
  eventVersion: 1,
  occurredAt: '2026-01-01T00:00:00.000Z',
  producer: 'reading-service',
  aggregateType: 'LibraryEntry',
  aggregateId: '0192f5a0-0000-7000-8000-000000000011',
  userId: '0192f5a0-0000-7000-8000-000000000001',
  bookId: '0192f5a0-0000-7000-8000-000000000020',
  libraryEntryId: '0192f5a0-0000-7000-8000-000000000012',
};

describe('ActivitiesService', () => {
  let prisma: {
    activity: {
      create: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
  };
  let follows: { feedActorIds: ReturnType<typeof vi.fn> };
  let service: ActivitiesService;

  beforeEach(() => {
    prisma = {
      activity: {
        create: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        count: vi.fn().mockResolvedValue(0),
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    follows = { feedActorIds: vi.fn().mockResolvedValue(['u1']) };
    const books = {
      getBooksByIds: vi.fn().mockResolvedValue(new Map()),
    };
    const users = {
      getProfilesBatch: vi.fn().mockResolvedValue(new Map()),
    };
    service = new ActivitiesService(
      prisma as unknown as PrismaService,
      books as unknown as BookCatalogClient,
      users as unknown as UserServiceClient,
      follows as unknown as FollowService,
    );
  });

  it('swallows duplicate eventId unique violations', async () => {
    const error = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['event_id'] },
    });
    prisma.activity.create.mockRejectedValue(error);

    await expect(
      service.handleDomainEvent(
        BOOK_ADDED_TO_LIBRARY_ROUTING_KEY,
        basePayload,
        basePayload.eventId,
      ),
    ).resolves.toBeUndefined();
  });

  it('feed uses followed actor ids', async () => {
    follows.feedActorIds.mockResolvedValue(['u1', 'u2']);
    prisma.activity.count.mockResolvedValue(0);
    prisma.activity.findMany.mockResolvedValue([]);

    await service.getFeed('u1', { limit: 20, offset: 0 }, 'Bearer x');

    expect(prisma.activity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          actorId: { in: ['u1', 'u2'] },
          deletedAt: null,
        },
      }),
    );
  });

  it('soft-deletes review activities on unpublish', async () => {
    prisma.activity.updateMany.mockResolvedValue({ count: 1 });
    await service.handleDomainEvent(
      'ReviewUnpublished.v1',
      { ...basePayload, reviewId: '0192f5a0-0000-7000-8000-000000000030' },
      basePayload.eventId,
    );
    expect(prisma.activity.updateMany).toHaveBeenCalled();
  });
});