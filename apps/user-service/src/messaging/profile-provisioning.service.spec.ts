import { Prisma } from '../generated/prisma/client.js';
import type { UserRegisteredV1Payload } from '../events/registration-events.js';
import { ProfileProvisioningService } from './profile-provisioning.service.js';
import type { ProfilesService } from '../profiles/profiles.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const EVENT_ID = '0192f5a0-0000-7000-8000-000000000010';
const USER_ID = '0192f5a0-0000-7000-8000-000000000001';

const payload: UserRegisteredV1Payload = {
  eventId: EVENT_ID,
  eventType: 'UserRegistered.v1',
  eventVersion: 1,
  occurredAt: '2026-01-01T00:00:00.000Z',
  producer: 'auth-service',
  aggregateType: 'User',
  aggregateId: USER_ID,
  userId: USER_ID,
};

describe('ProfileProvisioningService', () => {
  it('skips when the event was already processed', async () => {
    const findUnique = vi.fn().mockResolvedValue({ eventId: EVENT_ID });
    const create = vi.fn();
    const ensureProfileWithinTransaction = vi.fn();
    const $transaction = vi.fn(async (cb) =>
      cb({
        processedRegistrationEvent: { findUnique, create },
      }),
    );

    const service = new ProfileProvisioningService(
      { $transaction } as unknown as PrismaService,
      {
        ensureProfileWithinTransaction,
      } as unknown as ProfilesService,
    );

    await service.handleUserRegistered(payload);

    expect(ensureProfileWithinTransaction).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('provisions profile and records processed event', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const create = vi.fn().mockResolvedValue({ eventId: EVENT_ID });
    const ensureProfileWithinTransaction = vi.fn().mockResolvedValue({
      id: USER_ID,
      librisId: 'ABCDEFGH',
    });
    const $transaction = vi.fn(async (cb) =>
      cb({
        processedRegistrationEvent: { findUnique, create },
      }),
    );

    const service = new ProfileProvisioningService(
      { $transaction } as unknown as PrismaService,
      {
        ensureProfileWithinTransaction,
      } as unknown as ProfilesService,
    );

    await service.handleUserRegistered(payload);

    expect(ensureProfileWithinTransaction).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      USER_ID,
    );
    expect(create).toHaveBeenCalledWith({
      data: { eventId: EVENT_ID, userId: USER_ID },
    });
  });

  it('treats duplicate processed-event insert as success', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const duplicate = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'test',
    });
    const create = vi.fn().mockRejectedValue(duplicate);
    const ensureProfileWithinTransaction = vi.fn().mockResolvedValue({
      id: USER_ID,
      librisId: 'ABCDEFGH',
    });
    const $transaction = vi.fn(async (cb) =>
      cb({
        processedRegistrationEvent: { findUnique, create },
      }),
    );

    const service = new ProfileProvisioningService(
      { $transaction } as unknown as PrismaService,
      {
        ensureProfileWithinTransaction,
      } as unknown as ProfilesService,
    );

    await expect(service.handleUserRegistered(payload)).resolves.toBeUndefined();
  });
});