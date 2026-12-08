import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { connect } from 'amqplib';
import type { ChannelModel, ConfirmChannel, ConsumeMessage } from 'amqplib';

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

/** Survives sendToQueue retries where fields.routingKey becomes the queue name. */
export const ORIGINAL_ROUTING_KEY_HEADER = 'x-original-routing-key';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Unwatch = () => void;

@Injectable()
export class NotificationConsumerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationConsumerService.name);
  private connection: ChannelModel | undefined;
  private channel: ConfirmChannel | undefined;

  /** When false, no connect/reconnect work may start and shutdown is in progress. */
  #running = false;
  #reconnectAttempt = 0;
  #reconnectTimer: NodeJS.Timeout | undefined;
  /** Single-flight guard for connect/start. */
  #connectInFlight: Promise<void> | undefined;
  #consumerTag: string | undefined;
  #unwatchConnection: Unwatch | undefined;
  #unwatchChannel: Unwatch | undefined;
  /** In-flight message handlers (for graceful drain). */
  readonly #inFlight = new Set<Promise<void>>();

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

    this.#running = true;
    void this.#ensureConnected().catch((error) => {
      this.logger.error(
        `Unhandled notification consumer connect error: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.#running = false;
    this.#clearReconnectTimer();

    const inFlightConnect = this.#connectInFlight;
    if (inFlightConnect) {
      await inFlightConnect.catch(() => undefined);
    }

    const channel = this.channel;
    const consumerTag = this.#consumerTag;
    if (channel && consumerTag) {
      await channel.cancel(consumerTag).catch(() => undefined);
      this.#consumerTag = undefined;
    }

    await this.#waitForInFlight(this.settings.shutdownTimeoutMs);
    await this.#closeSession();
  }

  /**
   * Starts or restarts the consumer. Concurrent callers share one attempt.
   * Exposed for unit tests.
   */
  ensureConnectedForTests(): Promise<void> {
    return this.#ensureConnected();
  }

  /** Marks the loop as running without connecting. Exposed for unit tests. */
  enableForTests(): void {
    this.#running = true;
  }

  /** Exposed for unit tests that need to observe in-flight tracking. */
  inFlightCountForTests(): number {
    return this.#inFlight.size;
  }

  /**
   * Dispatches a delivery the same way `consume` does (tracked + catch-all).
   * Exposed for lifecycle unit tests.
   */
  dispatchMessageForTests(msg: ConsumeMessage | null): void {
    this.#dispatchMessage(msg);
  }

  /** Exposed for unit tests. */
  async onMessage(msg: ConsumeMessage | null): Promise<void> {
    if (msg === null) {
      return;
    }

    const settlement = createDeliverySettlement((action) => {
      if (action === 'ack') {
        this.#safeAck(msg);
      } else {
        this.#safeNack(msg);
      }
    });

    const routingKey = resolveDispatchRoutingKey(msg);

    try {
      const payload = parsePayload(msg.content);
      const eventId = resolveEventId(msg, payload);

      if (routingKey === null) {
        // Unknown identity: DLQ for ops visibility instead of silent drop.
        this.logger.warn(
          'Unknown notification event identity; dead-lettering message',
        );
        settlement.nack();
        return;
      }

      await this.delivery.handleDomainEvent(routingKey, payload, eventId);
      settlement.ack();
    } catch (error) {
      await this.handleFailure(msg, error, routingKey, settlement);
    }
  }

  private async handleFailure(
    msg: ConsumeMessage,
    error: unknown,
    routingKey: NotificationConsumerRoutingKey | null,
    settlement: DeliverySettlement,
  ): Promise<void> {
    const permanent = error instanceof PermanentEventError;
    const retries = retryCount(msg);
    const canRetry =
      !permanent &&
      routingKey !== null &&
      retries < this.settings.maxRetries;

    if (canRetry) {
      this.logger.warn(
        `Transient notification failure (retry ${retries + 1}/${this.settings.maxRetries}): ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );

      try {
        await this.publishRetry(msg, routingKey, retries + 1);
        // Ack only after broker confirm so a lost retry cannot leave us with
        // neither the original nor a redelivery (at-least-once; delivery_key
        // remains idempotent if both survive a crash window).
        settlement.ack();
      } catch (republishError) {
        // Do not requeue: republish failure with requeue=true hot-loops forever
        // because x-retry-count never advances on the original delivery.
        this.logger.error(
          `Retry republish could not be confirmed; dead-lettering original: ${
            republishError instanceof Error
              ? republishError.message
              : 'unknown error'
          }`,
        );
        settlement.nack();
      }
      return;
    }

    this.logger.error(
      `Dead-lettering notification message after ${retries} retries: ${
        error instanceof Error ? error.message : 'unknown'
      }`,
    );
    settlement.nack();
  }

  /**
   * Republish to the work queue and resolve only on a positive publisher
   * confirm. Rejects on write-buffer backpressure, thrown publish errors, or
   * negative confirms so the caller can DLQ without requeue hot-loops.
   */
  private publishRetry(
    msg: ConsumeMessage,
    routingKey: NotificationConsumerRoutingKey,
    nextRetryCount: number,
  ): Promise<void> {
    const channel = this.channel;
    if (channel === undefined) {
      return Promise.reject(new Error('notification consumer channel closed'));
    }

    const headers = {
      ...msg.properties.headers,
      'x-retry-count': nextRetryCount,
      // Preserve allowlisted original identity across sendToQueue redeliveries.
      [ORIGINAL_ROUTING_KEY_HEADER]: routingKey,
    };

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      /** `undefined` until the confirm callback runs (or we give up on it). */
      let confirmError: Error | null | undefined;
      /** `undefined` until `sendToQueue` returns. */
      let accepted: boolean | undefined;

      const settle = (): void => {
        if (settled) {
          return;
        }

        // Backpressure: do not wait for a confirm. The write may still be
        // buffered; delivery_key idempotency covers a late duplicate retry.
        if (accepted === false) {
          settled = true;
          this.logger.error(
            'Retry republish returned false (backpressure); treating as unconfirmed',
          );
          reject(new Error('retry publish backpressure'));
          return;
        }

        if (accepted !== true || confirmError === undefined) {
          return;
        }

        settled = true;
        if (confirmError) {
          reject(confirmError);
        } else {
          resolve();
        }
      };

      try {
        accepted = channel.sendToQueue(
          this.settings.queue,
          msg.content,
          {
            persistent: true,
            contentType: msg.properties.contentType,
            messageId: msg.properties.messageId,
            headers,
            type: msg.properties.type,
            appId: msg.properties.appId,
            timestamp: msg.properties.timestamp,
          },
          (err) => {
            try {
              confirmError = err
                ? err instanceof Error
                  ? err
                  : new Error('retry publish negatively confirmed')
                : null;
              settle();
            } catch (callbackError) {
              // Never let a late confirm callback become an unhandled rejection.
              this.logger.error(
                `Retry confirm callback failed: ${
                  callbackError instanceof Error
                    ? callbackError.message
                    : 'unknown error'
                }`,
              );
            }
          },
        );
      } catch (error) {
        settled = true;
        reject(
          error instanceof Error
            ? error
            : new Error('retry publish failed'),
        );
        return;
      }

      settle();
    });
  }

  #dispatchMessage(msg: ConsumeMessage | null): void {
    if (msg === null) {
      return;
    }

    const task = this.onMessage(msg).catch((error) => {
      this.logger.error(
        `Unhandled notification consumer message error: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    });

    this.#inFlight.add(task);
    void task.finally(() => {
      this.#inFlight.delete(task);
    });
  }

  async #ensureConnected(): Promise<void> {
    if (!this.#running || !this.settings.enabled) {
      return;
    }
    if (this.channel !== undefined && this.connection !== undefined) {
      return;
    }
    if (this.#connectInFlight) {
      return this.#connectInFlight;
    }

    this.#connectInFlight = this.#connectOnce().finally(() => {
      this.#connectInFlight = undefined;
    });
    return this.#connectInFlight;
  }

  async #connectOnce(): Promise<void> {
    try {
      await this.startConsumer();
      if (this.#running && this.channel !== undefined) {
        this.#reconnectAttempt = 0;
        this.logger.log('Notification consumer started');
      }
    } catch (error) {
      this.logger.error(
        `Failed to start notification consumer: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      await this.#closeSession();
      this.#scheduleReconnect();
    }
  }

  private async startConsumer(): Promise<void> {
    await this.#closeSession();

    const connection = await connect(
      withHeartbeat(this.settings.rabbitUrl, this.settings.heartbeat),
    );
    if (!this.#running) {
      await closeQuietly(connection);
      return;
    }

    this.connection = connection;
    this.#unwatchConnection = watchEmitter(connection, () => {
      this.#onSessionLost(connection);
    });

    // Confirm channel so retry republishes are broker-acked before we ack the
    // original delivery. Topology assert/bind/consume APIs are identical.
    const channel = await connection.createConfirmChannel();
    if (!this.#running) {
      await closeQuietly(channel);
      await closeQuietly(connection);
      this.connection = undefined;
      this.#unwatchConnection?.();
      this.#unwatchConnection = undefined;
      return;
    }

    this.channel = channel;
    this.#unwatchChannel = watchEmitter(channel, () => {
      this.#onSessionLost(channel);
    });
    await channel.prefetch(this.settings.prefetch);

    const dlx = `${this.settings.exchange}${DLX_SUFFIX}`;

    await channel.assertExchange(this.settings.exchange, 'topic', {
      durable: true,
    });
    await channel.assertExchange(dlx, 'direct', { durable: true });

    await channel.assertQueue(this.settings.dlq, { durable: true });
    await channel.bindQueue(
      this.settings.dlq,
      dlx,
      this.settings.queue,
    );

    await channel.assertQueue(this.settings.queue, {
      durable: true,
      deadLetterExchange: dlx,
      deadLetterRoutingKey: this.settings.queue,
    });

    for (const key of NOTIFICATION_CONSUMER_ROUTING_KEYS) {
      await channel.bindQueue(
        this.settings.queue,
        this.settings.exchange,
        key,
      );
    }

    if (!this.#running) {
      await this.#closeSession();
      return;
    }

    const consumeResult = await channel.consume(
      this.settings.queue,
      (msg) => {
        this.#dispatchMessage(msg);
      },
      { noAck: false },
    );
    this.#consumerTag = consumeResult.consumerTag;
  }

  #onSessionLost(source: ChannelModel | ConfirmChannel): void {
    if (!this.#running) {
      return;
    }
    if (source !== this.connection && source !== this.channel) {
      return;
    }

    this.logger.warn('Notification consumer broker session lost');
    this.#unwatchChannel?.();
    this.#unwatchConnection?.();
    this.#unwatchChannel = undefined;
    this.#unwatchConnection = undefined;
    this.connection = undefined;
    this.channel = undefined;
    this.#consumerTag = undefined;
    this.#scheduleReconnect();
  }

  #scheduleReconnect(): void {
    if (!this.#running || !this.settings.enabled) {
      return;
    }
    // Only dedupe timers here. `#connectInFlight` may still be set while
    // `#connectOnce` is unwinding after a failure; waiting for it would drop
    // the reconnect entirely.
    if (this.#reconnectTimer !== undefined) {
      return;
    }

    this.#reconnectAttempt += 1;
    const delayMs = reconnectDelayMs(
      this.#reconnectAttempt,
      this.settings.reconnectBaseDelayMs,
      this.settings.reconnectMaxDelayMs,
    );
    this.logger.warn(
      `Scheduling notification consumer reconnect attempt ${this.#reconnectAttempt} in ${delayMs} ms`,
    );
    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectTimer = undefined;
      void this.#ensureConnected().catch((error) => {
        this.logger.error(
          `Unhandled notification consumer reconnect error: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      });
    }, delayMs);
  }

  #clearReconnectTimer(): void {
    if (this.#reconnectTimer !== undefined) {
      clearTimeout(this.#reconnectTimer);
      this.#reconnectTimer = undefined;
    }
  }

  async #waitForInFlight(timeoutMs: number): Promise<void> {
    if (this.#inFlight.size === 0) {
      return;
    }

    const pending = Promise.allSettled(this.#inFlight);
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        pending,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
        }),
      ]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  async #closeSession(): Promise<void> {
    const channel = this.channel;
    const connection = this.connection;
    const consumerTag = this.#consumerTag;

    this.#unwatchChannel?.();
    this.#unwatchConnection?.();
    this.#unwatchChannel = undefined;
    this.#unwatchConnection = undefined;
    this.channel = undefined;
    this.connection = undefined;
    this.#consumerTag = undefined;

    if (channel && consumerTag) {
      await channel.cancel(consumerTag).catch(() => undefined);
    }
    await closeQuietly(channel);
    await closeQuietly(connection);
  }

  #safeAck(msg: ConsumeMessage): void {
    const channel = this.channel;
    if (channel === undefined) {
      this.logger.warn(
        'Skipping ack; channel closed (message eligible for redelivery)',
      );
      return;
    }
    try {
      channel.ack(msg);
    } catch (error) {
      this.logger.warn(
        `Ack failed after channel closure: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  #safeNack(msg: ConsumeMessage): void {
    const channel = this.channel;
    if (channel === undefined) {
      this.logger.warn(
        'Skipping nack; channel closed (message eligible for redelivery)',
      );
      return;
    }
    try {
      channel.nack(msg, false, false);
    } catch (error) {
      this.logger.warn(
        `Nack failed after channel closure: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }
}

interface DeliverySettlement {
  ack(): void;
  nack(): void;
}

function createDeliverySettlement(
  settle: (action: 'ack' | 'nack') => void,
): DeliverySettlement {
  let settled = false;
  return {
    ack(): void {
      if (settled) {
        return;
      }
      settled = true;
      settle('ack');
    },
    nack(): void {
      if (settled) {
        return;
      }
      settled = true;
      settle('nack');
    },
  };
}

/**
 * Resolve the event routing identity for dispatch.
 * Prefer fields.routingKey, then the preserved retry header, then allowlisted
 * properties.type. Never trust arbitrary metadata outside the bound key set.
 */
export function resolveDispatchRoutingKey(
  msg: ConsumeMessage,
): NotificationConsumerRoutingKey | null {
  if (isNotificationRoutingKey(msg.fields.routingKey)) {
    return msg.fields.routingKey;
  }

  const headers = msg.properties.headers;
  if (headers !== undefined && headers !== null) {
    const fromHeader = headers[ORIGINAL_ROUTING_KEY_HEADER];
    if (
      typeof fromHeader === 'string' &&
      isNotificationRoutingKey(fromHeader)
    ) {
      return fromHeader;
    }
  }

  const fromType = msg.properties.type;
  if (typeof fromType === 'string' && isNotificationRoutingKey(fromType)) {
    return fromType;
  }

  return null;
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

/** Bounded exponential backoff with ±20% jitter. Exported for unit tests. */
export function reconnectDelayMs(
  attempt: number,
  baseMs: number,
  maxMs: number,
): number {
  const raw = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
  const jitter = Math.floor(raw * 0.2 * Math.random());
  return Math.min(maxMs, Math.max(baseMs, raw - jitter));
}

function withHeartbeat(url: string, heartbeatSec: number): string {
  const parsed = new URL(url);
  parsed.searchParams.set('heartbeat', String(heartbeatSec));
  return parsed.toString();
}

function watchEmitter(
  emitter: {
    on(event: string, listener: (...args: unknown[]) => void): unknown;
    removeListener?(
      event: string,
      listener: (...args: unknown[]) => void,
    ): unknown;
    off?(event: string, listener: (...args: unknown[]) => void): unknown;
  },
  onLost: () => void,
): Unwatch {
  const onError = (): void => {
    onLost();
  };
  const onClose = (): void => {
    onLost();
  };
  emitter.on('error', onError);
  emitter.on('close', onClose);
  return () => {
    if (typeof emitter.off === 'function') {
      emitter.off('error', onError);
      emitter.off('close', onClose);
      return;
    }
    if (typeof emitter.removeListener === 'function') {
      emitter.removeListener('error', onError);
      emitter.removeListener('close', onClose);
    }
  };
}

async function closeQuietly(closable?: {
  close(): Promise<unknown>;
}): Promise<void> {
  try {
    await closable?.close();
  } catch {
    // Already closed or unusable.
  }
}

export { TransientEventError };
