import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';

import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

const INSTANCE_ID_PREFIX = 'book-catalog-service';
const INSTANCE_ID_MAX_LENGTH = 128;

let processInstanceId: string | undefined;

/**
 * The identity this process uses as `outbox_events.locked_by`.
 *
 * Generated on first use and then fixed for the lifetime of the process, even
 * if several settings objects are created (e.g. in tests). The random suffix
 * keeps two processes apart even when they share a host name and a PID, which
 * is common for containers.
 */
export function getProcessInstanceId(): string {
  processInstanceId ??= buildInstanceId();
  return processInstanceId;
}

function buildInstanceId(): string {
  const host = hostname()
    .replace(/[^A-Za-z0-9.-]/g, '-')
    .slice(0, 48);
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  return `${INSTANCE_ID_PREFIX}:${host}:${process.pid}:${suffix}`.slice(
    0,
    INSTANCE_ID_MAX_LENGTH,
  );
}

/**
 * Typed, read-once view of the outbox publisher settings in the validated
 * environment, so no other class touches raw configuration keys.
 *
 * The RabbitMQ URL normally contains credentials. It is kept in a private
 * field behind a getter, so it is not an own enumerable property: logging or
 * serializing this object (`JSON.stringify`, `console.log`) never reveals it.
 * Nothing in this class logs anything.
 */
@Injectable()
export class OutboxPublisherSettings {
  readonly enabled: boolean;
  readonly exchange: string;
  readonly pollIntervalMs: number;
  readonly batchSize: number;
  readonly leaseMs: number;
  readonly maxRetries: number;
  readonly retryBaseDelayMs: number;
  readonly retryMaxDelayMs: number;
  readonly connectTimeoutMs: number;
  readonly publishTimeoutMs: number;
  readonly reconnectBaseDelayMs: number;
  readonly reconnectMaxDelayMs: number;
  readonly shutdownTimeoutMs: number;
  readonly heartbeatSec: number;
  /** Lease owner written to `locked_by`; stable for the process lifetime. */
  readonly instanceId: string;

  readonly #rabbitmqUrl: string | undefined;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.enabled = config.get('OUTBOX_PUBLISHER_ENABLED', { infer: true });
    // An empty value is allowed (and means "none") while the publisher is off.
    this.#rabbitmqUrl =
      config.get('RABBITMQ_URL', { infer: true }) || undefined;
    this.exchange = config.get('RABBITMQ_EXCHANGE', { infer: true });
    this.pollIntervalMs = config.get('OUTBOX_POLL_INTERVAL_MS', {
      infer: true,
    });
    this.batchSize = config.get('OUTBOX_BATCH_SIZE', { infer: true });
    this.leaseMs = config.get('OUTBOX_LEASE_MS', { infer: true });
    this.maxRetries = config.get('OUTBOX_MAX_RETRIES', { infer: true });
    this.retryBaseDelayMs = config.get('OUTBOX_RETRY_BASE_DELAY_MS', {
      infer: true,
    });
    this.retryMaxDelayMs = config.get('OUTBOX_RETRY_MAX_DELAY_MS', {
      infer: true,
    });
    this.connectTimeoutMs = config.get('OUTBOX_CONNECT_TIMEOUT_MS', {
      infer: true,
    });
    this.publishTimeoutMs = config.get('OUTBOX_PUBLISH_TIMEOUT_MS', {
      infer: true,
    });
    this.reconnectBaseDelayMs = config.get('OUTBOX_RECONNECT_BASE_DELAY_MS', {
      infer: true,
    });
    this.reconnectMaxDelayMs = config.get('OUTBOX_RECONNECT_MAX_DELAY_MS', {
      infer: true,
    });
    this.shutdownTimeoutMs = config.get('OUTBOX_SHUTDOWN_TIMEOUT_MS', {
      infer: true,
    });
    this.heartbeatSec = config.get('RABBITMQ_HEARTBEAT_SEC', { infer: true });
    this.instanceId = getProcessInstanceId();
  }

  /** The `amqp://` / `amqps://` URL, or `undefined` when none is configured. */
  get rabbitmqUrl(): string | undefined {
    return this.#rabbitmqUrl;
  }
}
