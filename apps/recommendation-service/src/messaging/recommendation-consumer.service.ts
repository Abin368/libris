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
  BOOK_COVER_UPDATED_EVENT_VERSION,
  BOOK_COVER_UPDATED_ROUTING_KEY,
  PermanentEventError,
  type BookCoverUpdatedV1Payload,
} from '../events/recommendation-consumer-events.js';
import { RecommendationCacheInvalidationService } from './recommendation-cache-invalidation.service.js';
import { RecommendationConsumerSettings } from './recommendation-consumer.settings.js';

const DLX_SUFFIX = '.dlx';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class RecommendationConsumerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RecommendationConsumerService.name);
  private connection: ChannelModel | undefined;
  private channel: Channel | undefined;

  /** When false, no connect/reconnect work may start. */
  #running = false;
  #reconnectAttempt = 0;
  #reconnectTimer: NodeJS.Timeout | undefined;
  /** Single-flight guard for connect/start. */
  #connectInFlight: Promise<void> | undefined;
  #consumerTag: string | undefined;

  constructor(
    @Inject(RecommendationConsumerSettings)
    private readonly settings: RecommendationConsumerSettings,
    @Inject(RecommendationCacheInvalidationService)
    private readonly cacheInvalidation: RecommendationCacheInvalidationService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.settings.enabled) {
      this.logger.log('Recommendation consumer is disabled');
      return;
    }

    this.#running = true;
    void this.#ensureConnected().catch((error) => {
      this.logger.error(
        `Unhandled recommendation consumer connect error: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.#running = false;
    this.#clearReconnectTimer();
    const inFlight = this.#connectInFlight;
    if (inFlight) {
      await inFlight.catch(() => undefined);
    }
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

  /** Exposed for unit tests. */
  async onMessage(msg: ConsumeMessage | null): Promise<void> {
    if (msg === null || this.channel === undefined) {
      return;
    }

    try {
      const payload = parseBookCoverUpdatedPayload(msg.content);
      await this.cacheInvalidation.handleBookCoverUpdated(payload);
      this.channel.ack(msg);
    } catch (error) {
      await this.handleFailure(msg, error);
    }
  }

  private async handleFailure(
    msg: ConsumeMessage,
    error: unknown,
  ): Promise<void> {
    if (this.channel === undefined) {
      return;
    }

    const permanent = error instanceof PermanentEventError;
    const retries = retryCount(msg);
    const canRetry = !permanent && retries < this.settings.maxRetries;

    if (canRetry) {
      const nextRetry = retries + 1;
      this.logger.warn(
        `Transient recommendation consumer failure (retry ${nextRetry}/${this.settings.maxRetries}): ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );

      const delayMs = retryDelayMs(nextRetry);
      if (delayMs > 0) {
        await sleep(delayMs);
      }
      if (this.channel === undefined || !this.#running) {
        return;
      }

      const headers = {
        ...msg.properties.headers,
        'x-retry-count': nextRetry,
      };
      this.channel.sendToQueue(this.settings.queue, msg.content, {
        persistent: true,
        contentType: msg.properties.contentType ?? 'application/json',
        contentEncoding: msg.properties.contentEncoding,
        messageId: msg.properties.messageId,
        headers,
        type: msg.properties.type ?? BOOK_COVER_UPDATED_ROUTING_KEY,
        appId: msg.properties.appId,
        timestamp: msg.properties.timestamp,
      });
      this.channel.ack(msg);
      return;
    }

    this.logger.error(
      `Dead-lettering recommendation message after ${retries} retries: ${
        error instanceof Error ? error.message : 'unknown'
      }`,
    );
    this.channel.nack(msg, false, false);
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
      this.#reconnectAttempt = 0;
      this.logger.log('Recommendation consumer started');
    } catch (error) {
      this.logger.error(
        `Failed to start recommendation consumer: ${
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
    this.#watchConnection(connection);

    const channel = await connection.createChannel();
    if (!this.#running) {
      await closeQuietly(channel);
      await closeQuietly(connection);
      this.connection = undefined;
      return;
    }

    this.channel = channel;
    this.#watchChannel(channel);
    await channel.prefetch(this.settings.prefetch);

    const dlx = `${this.settings.exchange}${DLX_SUFFIX}`;

    await channel.assertExchange(this.settings.exchange, 'topic', {
      durable: true,
    });
    await channel.assertExchange(dlx, 'direct', { durable: true });

    await channel.assertQueue(this.settings.dlq, { durable: true });
    await channel.bindQueue(this.settings.dlq, dlx, this.settings.queue);

    await channel.assertQueue(this.settings.queue, {
      durable: true,
      deadLetterExchange: dlx,
      deadLetterRoutingKey: this.settings.queue,
    });

    await channel.bindQueue(
      this.settings.queue,
      this.settings.exchange,
      BOOK_COVER_UPDATED_ROUTING_KEY,
    );

    const consumeResult = await channel.consume(
      this.settings.queue,
      (msg) => {
        void this.onMessage(msg);
      },
      { noAck: false },
    );
    this.#consumerTag = consumeResult.consumerTag;
  }

  #watchConnection(connection: ChannelModel): void {
    connection.on('error', () => {
      this.#onSessionLost();
    });
    connection.on('close', () => {
      this.#onSessionLost();
    });
  }

  #watchChannel(channel: Channel): void {
    channel.on('error', () => {
      this.#onSessionLost();
    });
    channel.on('close', () => {
      this.#onSessionLost();
    });
  }

  #onSessionLost(): void {
    if (!this.#running) {
      return;
    }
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
      `Scheduling recommendation consumer reconnect attempt ${this.#reconnectAttempt} in ${delayMs} ms`,
    );
    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectTimer = undefined;
      void this.#ensureConnected().catch((error) => {
        this.logger.error(
          `Unhandled recommendation consumer reconnect error: ${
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

  async #closeSession(): Promise<void> {
    const channel = this.channel;
    const connection = this.connection;
    const consumerTag = this.#consumerTag;
    this.channel = undefined;
    this.connection = undefined;
    this.#consumerTag = undefined;

    if (channel && consumerTag) {
      await channel.cancel(consumerTag).catch(() => undefined);
    }
    await closeQuietly(channel);
    await closeQuietly(connection);
  }
}

export function parseBookCoverUpdatedPayload(
  buffer: Buffer,
): BookCoverUpdatedV1Payload {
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

  const coverImageUrl =
    record.coverImageUrl === null
      ? null
      : typeof record.coverImageUrl === 'string'
        ? record.coverImageUrl
        : undefined;
  const coverOverrideUrl =
    record.coverOverrideUrl === null
      ? null
      : typeof record.coverOverrideUrl === 'string'
        ? record.coverOverrideUrl
        : undefined;

  if (
    record.eventType !== BOOK_COVER_UPDATED_ROUTING_KEY ||
    record.eventVersion !== BOOK_COVER_UPDATED_EVENT_VERSION ||
    typeof record.eventId !== 'string' ||
    !UUID_PATTERN.test(record.eventId) ||
    typeof record.occurredAt !== 'string' ||
    typeof record.producer !== 'string' ||
    typeof record.aggregateType !== 'string' ||
    typeof record.aggregateId !== 'string' ||
    !UUID_PATTERN.test(record.aggregateId) ||
    typeof record.bookId !== 'string' ||
    !UUID_PATTERN.test(record.bookId) ||
    typeof record.providerVolumeId !== 'string' ||
    record.providerVolumeId.length < 1 ||
    coverImageUrl === undefined ||
    coverOverrideUrl === undefined
  ) {
    throw new PermanentEventError('invalid BookCoverUpdated payload');
  }

  return record as unknown as BookCoverUpdatedV1Payload;
}

function retryCount(msg: ConsumeMessage): number {
  const headers = msg.properties.headers;
  if (headers === undefined || headers === null) {
    return 0;
  }
  const value = headers['x-retry-count'];
  return typeof value === 'number' && value >= 0 ? value : 0;
}

/** Bounded delay before queue republish so retries are not an immediate spin. */
function retryDelayMs(nextRetryCount: number): number {
  const raw = Math.min(5_000, 250 * 2 ** Math.max(0, nextRetryCount - 1));
  return Math.max(0, raw);
}

function reconnectDelayMs(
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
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
