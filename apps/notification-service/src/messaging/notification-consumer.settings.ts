import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

@Injectable()
export class NotificationConsumerSettings {
  readonly enabled: boolean;
  readonly rabbitUrl: string;
  readonly exchange: string;
  readonly heartbeat: number;
  readonly queue: string;
  readonly dlq: string;
  readonly prefetch: number;
  readonly maxRetries: number;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.enabled = config.get('NOTIFICATION_CONSUMER_ENABLED', { infer: true });
    this.rabbitUrl = config.get('RABBITMQ_URL', { infer: true });
    this.exchange = config.get('RABBITMQ_EXCHANGE', { infer: true });
    this.heartbeat = config.get('RABBITMQ_HEARTBEAT', { infer: true });
    this.queue = config.get('NOTIFICATION_CONSUMER_QUEUE', { infer: true });
    this.dlq = config.get('NOTIFICATION_CONSUMER_DLQ', { infer: true });
    this.prefetch = config.get('NOTIFICATION_CONSUMER_PREFETCH', {
      infer: true,
    });
    this.maxRetries = config.get('NOTIFICATION_CONSUMER_MAX_RETRIES', {
      infer: true,
    });
  }
}
