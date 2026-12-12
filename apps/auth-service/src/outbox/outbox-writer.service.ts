import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client.js';

export interface OutboxPayloadContext {
  readonly eventId: string;
  readonly occurredAt: Date;
}

export interface OutboxEventToWrite {
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly eventType: string;
  readonly eventVersion: number;
  readonly buildPayload: (
    context: OutboxPayloadContext,
  ) => Prisma.InputJsonObject;
}

/**
 * Transaction-scoped writer for `outbox_events`.
 *
 * Deliberately does not inject `PrismaService`: callers must supply an active
 * `Prisma.TransactionClient`, making it structurally impossible to enqueue an
 * outbox event outside the domain state transaction.
 */
@Injectable()
export class OutboxWriterService {
  async enqueue(
    tx: Prisma.TransactionClient,
    event: OutboxEventToWrite,
  ): Promise<{ id: string }> {
    const eventId = randomUUID();
    const occurredAt = new Date();
    const payload = event.buildPayload({ eventId, occurredAt });

    return await tx.outboxEvent.create({
      data: {
        id: eventId,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        eventType: event.eventType,
        eventVersion: event.eventVersion,
        payload,
        createdAt: occurredAt,
        nextRetryAt: occurredAt,
      },
      select: { id: true },
    });
  }
}
