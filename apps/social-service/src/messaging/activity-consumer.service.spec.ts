import type { ConsumeMessage } from 'amqplib';

import type { ActivitiesService } from '../social/activities.service.js';
import { ActivityConsumerService } from './activity-consumer.service.js';
import type { ActivityConsumerSettings } from './activity-consumer.settings.js';

describe('ActivityConsumerService', () => {
  it('acks after successful domain handling', async () => {
    const settings = { enabled: false } as ActivityConsumerSettings;
    const activities = {
      handleDomainEvent: vi.fn().mockResolvedValue(undefined),
    } as unknown as ActivitiesService;
    const consumer = new ActivityConsumerService(settings, activities);

    const ack = vi.fn();
    const channel = { ack, nack: vi.fn() };
    (consumer as unknown as { channel: typeof channel }).channel = channel;

    const payload = {
      eventId: '0192f5a0-0000-7000-8000-000000000010',
      eventType: 'BookAddedToLibrary.v1',
      eventVersion: 1,
      occurredAt: '2026-01-01T00:00:00.000Z',
      producer: 'reading-service',
      aggregateType: 'LibraryEntry',
      aggregateId: '0192f5a0-0000-7000-8000-000000000011',
      userId: '0192f5a0-0000-7000-8000-000000000001',
      bookId: '0192f5a0-0000-7000-8000-000000000020',
    };

    const msg = {
      content: Buffer.from(JSON.stringify(payload)),
      fields: { routingKey: 'BookAddedToLibrary.v1' },
      properties: { messageId: payload.eventId },
    } as unknown as ConsumeMessage;

    await consumer.onMessage(msg);

    expect(activities.handleDomainEvent).toHaveBeenCalled();
    expect(ack).toHaveBeenCalledWith(msg);
  });
});