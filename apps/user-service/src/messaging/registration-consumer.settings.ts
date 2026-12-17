import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

@Injectable()
export class RegistrationConsumerSettings {
  readonly enabled: boolean;
  readonly rabbitUrl: string;
  readonly exchange: string;
  readonly queue: string;
  readonly dlq: string;
  readonly heartbeat: number;
  readonly prefetch: number;
  readonly maxRetries: number;
  readonly reconnectBaseDelayMs: number;
  readonly reconnectMaxDelayMs: number;
  readonly shutdownTimeoutMs: number;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.enabled = config.get('PROFILE_PROVISIONING_CONSUMER_ENABLED', {
      infer: true,
    });
    this.rabbitUrl = config.get('RABBITMQ_URL', { infer: true }) ?? '';
    this.exchange = config.get('RABBITMQ_EXCHANGE', { infer: true });
    this.queue = config.get('PROFILE_PROVISIONING_QUEUE', { infer: true });
    this.dlq = config.get('PROFILE_PROVISIONING_DLQ', { infer: true });
    this.heartbeat = config.get('RABBITMQ_HEARTBEAT_SEC', { infer: true });
    this.prefetch = config.get('PROFILE_PROVISIONING_PREFETCH', { infer: true });
    this.maxRetries = config.get('PROFILE_PROVISIONING_MAX_RETRIES', {
      infer: true,
    });
    this.reconnectBaseDelayMs = config.get(
      'PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS',
      { infer: true },
    );
    this.reconnectMaxDelayMs = config.get(
      'PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS',
      { infer: true },
    );
    this.shutdownTimeoutMs = config.get(
      'PROFILE_PROVISIONING_SHUTDOWN_TIMEOUT_MS',
      { infer: true },
    );
  }
}
