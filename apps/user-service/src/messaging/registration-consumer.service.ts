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
  REGISTRATION_CONSUMER_ROUTING_KEYS,
  type RegistrationConsumerRoutingKey,
  type UserRegisteredV1Payload,
  USER_REGISTERED_ROUTING_KEY,
} from '../events/registration-events.js';
import { ProfileProvisioningService } from './profile-provisioning.service.js';
import { RegistrationConsumerSettings } from './registration-consumer.settings.js';

const PREFETCH = 10;
const DLX_SUFFIX = '.dlx';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class RegistrationConsumerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RegistrationConsumerService.name);
  private connection: ChannelModel | undefined;
  private channel: Channel | undefined;

  constructor(
    @Inject(RegistrationConsumerSettings)
    private readonly settings: RegistrationConsumerSettings,
    @Inject(ProfileProvisioningService)
    private readonly provisioning: ProfileProvisioningService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.settings.enabled) {
      this.logger.log('Profile provisioning consumer is disabled');
      return;
    }

    try {
      await this.startConsumer();
      this.logger.log('Profile provisioning consumer started');
    } catch {
      this.logger.error('Failed to start profile provisioning consumer');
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
    await this.channel.prefetch(PREFETCH);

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

    for (const key of REGISTRATION_CONSUMER_ROUTING_KEYS) {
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

  async onMessage(msg: ConsumeMessage | null): Promise<void> {
    if (msg === null || this.channel === undefined) {
      return;
    }

    const routingKey = msg.fields.routingKey;

    try {
      const payload = parseUserRegisteredPayload(msg.content);

      if (!isRegistrationRoutingKey(routingKey)) {
        this.channel.ack(msg);
        return;
      }

      if (payload.eventType !== USER_REGISTERED_ROUTING_KEY) {
        this.channel.ack(msg);
        return;
      }

      await this.provisioning.handleUserRegistered(payload);

      this.channel.ack(msg);
    } catch {
      this.channel.nack(msg, false, false);
    }
  }
}

function isRegistrationRoutingKey(
  key: string,
): key is RegistrationConsumerRoutingKey {
  return (REGISTRATION_CONSUMER_ROUTING_KEYS as readonly string[]).includes(
    key,
  );
}

function parseUserRegisteredPayload(buffer: Buffer): UserRegisteredV1Payload {
  let raw: unknown;
  try {
    raw = JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new Error('invalid json');
  }

  if (typeof raw !== 'object' || raw === null) {
    throw new Error('invalid payload');
  }

  const record = raw as Record<string, unknown>;

  if (
    typeof record.eventId !== 'string' ||
    !UUID_PATTERN.test(record.eventId) ||
    typeof record.eventType !== 'string' ||
    typeof record.occurredAt !== 'string' ||
    typeof record.userId !== 'string' ||
    !UUID_PATTERN.test(record.userId)
  ) {
    throw new Error('invalid payload');
  }

  return record as unknown as UserRegisteredV1Payload;
}

function withHeartbeat(url: string, heartbeatSec: number): string {
  const parsed = new URL(url);
  parsed.searchParams.set('heartbeat', String(heartbeatSec));
  return parsed.toString();
}