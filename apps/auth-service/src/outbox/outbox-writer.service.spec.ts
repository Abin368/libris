import { Logger } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client.js';
import {
  type OutboxEventToWrite,
  OutboxWriterService,
} from './outbox-writer.service.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('OutboxWriterService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('inserts an outbox event through the caller transaction with matching eventId', async () => {
    const create = vi
      .fn()
      .mockImplementation(({ data }: { data: { id: string } }) =>
        Promise.resolve({ id: data.id }),
      );
    const tx = {
      outboxEvent: { create },
    } as unknown as Prisma.TransactionClient;

    const event: OutboxEventToWrite = {
      aggregateType: 'UserProfile',
      aggregateId: '0192f5a0-0000-7000-8000-000000000001',
      eventType: 'UserProfileUpdated.v1',
      eventVersion: 1,
      buildPayload: ({ eventId, occurredAt }) => ({
        eventId,
        occurredAt: occurredAt.toISOString(),
      }),
    };

    const writer = new OutboxWriterService();
    const result = await writer.enqueue(tx, event);

    expect(result.id).toMatch(UUID_REGEX);
    expect(create).toHaveBeenCalledTimes(1);

    const callArg = create.mock.calls[0][0] as {
      data: {
        id: string;
        aggregateType: string;
        aggregateId: string;
        eventType: string;
        eventVersion: number;
        payload: { eventId: string; occurredAt: string };
        createdAt: Date;
        nextRetryAt: Date;
      };
      select: { id: true };
    };

    expect(callArg.select).toEqual({ id: true });
    expect(callArg.data.id).toBe(result.id);
    expect(callArg.data.aggregateType).toBe('UserProfile');
    expect(callArg.data.aggregateId).toBe(
      '0192f5a0-0000-7000-8000-000000000001',
    );
    expect(callArg.data.eventType).toBe('UserProfileUpdated.v1');
    expect(callArg.data.eventVersion).toBe(1);
    expect(callArg.data.payload.eventId).toBe(callArg.data.id);
    expect(callArg.data.createdAt).toBeInstanceOf(Date);
    expect(callArg.data.nextRetryAt).toEqual(callArg.data.createdAt);
    expect(callArg.data.payload.occurredAt).toBe(
      callArg.data.createdAt.toISOString(),
    );
  });

  it('generates distinct event UUIDs for separate writes', async () => {
    const create = vi
      .fn()
      .mockImplementation(({ data }: { data: { id: string } }) =>
        Promise.resolve({ id: data.id }),
      );
    const tx = {
      outboxEvent: { create },
    } as unknown as Prisma.TransactionClient;
    const writer = new OutboxWriterService();
    const event: OutboxEventToWrite = {
      aggregateType: 'UserProfile',
      aggregateId: '0192f5a0-0000-7000-8000-000000000001',
      eventType: 'UserProfileUpdated.v1',
      eventVersion: 1,
      buildPayload: ({ eventId }) => ({ eventId }),
    };

    const first = await writer.enqueue(tx, event);
    const second = await writer.enqueue(tx, event);

    expect(first.id).not.toBe(second.id);
  });

  it('propagates persistence errors so the surrounding transaction rolls back', async () => {
    const dbError = new Error('outbox insert failed');
    const create = vi.fn().mockRejectedValue(dbError);
    const tx = {
      outboxEvent: { create },
    } as unknown as Prisma.TransactionClient;
    const writer = new OutboxWriterService();

    await expect(
      writer.enqueue(tx, {
        aggregateType: 'UserProfile',
        aggregateId: '0192f5a0-0000-7000-8000-000000000001',
        eventType: 'UserProfileUpdated.v1',
        eventVersion: 1,
        buildPayload: ({ eventId }) => ({ eventId }),
      }),
    ).rejects.toBe(dbError);
  });

  it('does not log event payloads', async () => {
    const logSpy = vi.spyOn(Logger.prototype, 'log');
    const debugSpy = vi.spyOn(Logger.prototype, 'debug');
    const create = vi
      .fn()
      .mockImplementation(({ data }: { data: { id: string } }) =>
        Promise.resolve({ id: data.id }),
      );
    const tx = {
      outboxEvent: { create },
    } as unknown as Prisma.TransactionClient;

    await new OutboxWriterService().enqueue(tx, {
      aggregateType: 'UserProfile',
      aggregateId: '0192f5a0-0000-7000-8000-000000000001',
      eventType: 'UserProfileUpdated.v1',
      eventVersion: 1,
      buildPayload: ({ eventId }) => ({
        eventId,
        sensitiveLookingBio: 'do-not-log-me',
      }),
    });

    expect(logSpy).not.toHaveBeenCalled();
    expect(debugSpy).not.toHaveBeenCalled();
  });
});
