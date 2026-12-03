import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { connect } from 'amqplib';
import type { Channel, ChannelModel, ConsumeMessage } from 'amqplib';

import {
  NOTIFICATION_CONSUMER_ROUTING_KEYS,
  PermanentEventError,
  TransientEventError,
  type LibrisDomainEventPayload,
  type NotificationConsumerRoutingKey,
} from '../events/notification-events.js';
import { NotificationDeliveryService } from '../notifications/notification-delivery.service.js';
import { NotificationConsumerSettings } from './notification-consumer.settings.js';

const DLX_SUFFIX = '.dlx';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class NotificationConsumerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationConsumerService.name);
  private connection: ChannelModel | undefined;
  private channel: Channel | undefined;

  constructor(
    @Inject(NotificationConsumerSettings)
    private readonly settings: NotificationConsumerSettings,
    @Inject(NotificationDeliveryService)
    private readonly delivery: NotificationDeliveryService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.settings.enabled) {
      this.logger.log('Notification consumer is disabled');
      return;
    }

    try {
      await this.startConsumer();
      this.logger.log('Notification consumer started');
    } catch (error) {
      this.logger.error(
        `Failed to start notification consumer: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
  }

  private async startConsumer(): Promise<void> {
    this.connection = await connect(
      withHeartbeat(this.settings.rabbitUrl, this.settings.heartbeat),
    );
    this.channel = await this.connection.createChannel();
    await this.channel.prefetch(this.settings.prefetch);

    const dlx = `${this.settings.exchange}${DLX_SUFFIX}`;

    await this.channel.assertExchange(this.settings.exchange, 'topic', {
      durable: true,
    });
    await this.channel.assertExchange(dlx, 'direct', { durable: true });

    await this.channel.assertQueue(this.settings.dlq, { durable: true });
    await this.channel.bindQueue(
      this.settings.dlq,
      dlx,
      this.settings.queue,
    );

    await this.channel.assertQueue(this.settings.queue, {
      durable: true,
      deadLetterExchange: dlx,
      deadLetterRoutingKey: this.settings.queue,
    });

    for (const key of NOTIFICATION_CONSUMER_ROUTING_KEYS) {
      await this.channel.bindQueue(
        this.settings.queue,
        this.settings.exchange,
        key,
      );
    }

    await this.channel.consume(
      this.settings.queue,
      (msg) => {
        void this.onMessage(msg);
      },
      { noAck: false },
    );
  }

  /** Exposed for unit tests. */
  async onMessage(msg: ConsumeMessage | null): Promise<void> {
    if (msg === null || this.channel === undefined) {
      return;
    }

    const routingKey = msg.fields.routingKey;

    try {
      const payload = parsePayload(msg.content);
      const eventId = resolveEventId(msg, payload);

      if (!isNotificationRoutingKey(routingKey)) {
        this.channel.ack(msg);
        return;
      }

      await this.delivery.handleDomainEvent(routingKey, payload, eventId);
      this.channel.ack(msg);
    } catch (error) {
      this.handleFailure(msg, error);
    }
  }

  private handleFailure(msg: ConsumeMessage, error: unknown): void {
    if (this.channel === undefined) {
      return;
    }

    const permanent = error instanceof PermanentEventError;
    const retries = retryCount(msg);
    const canRetry = !permanent && retries < this.settings.maxRetries;

    if (canRetry) {
      this.logger.warn(
        `Transient notification failure (retry ${retries + 1}/${this.settings.maxRetries}): ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
      const headers = {
        ...msg.properties.headers,
        'x-retry-count': retries + 1,
      };
      // Republish then ack so a crash between publish and ack still redelivers
      // the original message (at-least-once). delivery_key remains idempotent.
      this.channel.sendToQueue(this.settings.queue, msg.content, {
        persistent: true,
        contentType: msg.properties.contentType,
        messageId: msg.properties.messageId,
        headers,
        type: msg.properties.type,
        appId: msg.properties.appId,
        timestamp: msg.properties.timestamp,
      });
      this.channel.ack(msg);
      return;
    }

    this.logger.error(
      `Dead-lettering notification message after ${retries} retries: ${
        error instanceof Error ? error.message : 'unknown'
      }`,
    );
    this.channel.nack(msg, false, false);
  }
}

function isNotificationRoutingKey(
  key: string,
): key is NotificationConsumerRoutingKey {
  return (NOTIFICATION_CONSUMER_ROUTING_KEYS as readonly string[]).includes(
    key,
  );
}

function resolveEventId(
  msg: ConsumeMessage,
  payload: LibrisDomainEventPayload,
): string {
  const fromHeader = msg.properties.messageId;
  if (typeof fromHeader === 'string' && UUID_PATTERN.test(fromHeader)) {
    return fromHeader;
  }
  return payload.eventId;
}

function parsePayload(buffer: Buffer): LibrisDomainEventPayload {
  let raw: unknown;
  try {
    raw = JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new PermanentEventError('invalid json');
  }

  if (typeof raw !== 'object' || raw === null) {
    throw new PermanentEventError('invalid payload');
  }

  const record = raw as Record<string, unknown>;

  if (
    typeof record.eventId !== 'string' ||
    !UUID_PATTERN.test(record.eventId) ||
    typeof record.eventType !== 'string' ||
    typeof record.occurredAt !== 'string' ||
    typeof record.producer !== 'string' ||
    typeof record.aggregateType !== 'string' ||
    typeof record.aggregateId !== 'string'
  ) {
    throw new PermanentEventError('invalid payload envelope');
  }

  const hasUserId =
    typeof record.userId === 'string' && UUID_PATTERN.test(record.userId);
  const hasFollowerPair =
    typeof record.followerId === 'string' &&
    UUID_PATTERN.test(record.followerId) &&
    typeof record.followingId === 'string' &&
    UUID_PATTERN.test(record.followingId);

  if (!hasUserId && !hasFollowerPair) {
    throw new PermanentEventError('invalid payload identities');
  }

  return record as unknown as LibrisDomainEventPayload;
}

function retryCount(msg: ConsumeMessage): number {
  const headers = msg.properties.headers;
  if (headers === undefined || headers === null) {
    return 0;
  }
  const value = headers['x-retry-count'];
  return typeof value === 'number' && value >= 0 ? value : 0;
}

function withHeartbeat(url: string, heartbeatSec: number): string {
  const parsed = new URL(url);
  parsed.searchParams.set('heartbeat', String(heartbeatSec));
  return parsed.toString();
}

export { TransientEventError };
