import { Inject, Injectable, Logger } from '@nestjs/common';
import { connect } from 'amqplib';
import type { ChannelModel, ConfirmChannel, Options } from 'amqplib';

import { classifyOutboxError, OutboxPublishError } from './outbox-error.js';
import type { OutboxErrorCode } from './outbox-error.js';
import { OutboxPublisherSettings } from './outbox-publisher.settings.js';
import type {
  OutboxTransport,
  OutboxTransportEvent,
} from './outbox-transport.js';

/** `appId` message property: which service produced the message. */
export const OUTBOX_MESSAGE_APP_ID = 'book-catalog-service';

const EXCHANGE_TYPE = 'topic';
const MAX_ROUTING_KEY_BYTES = 255;

type SessionListener = (code: OutboxErrorCode) => void;

/**
 * One connection + confirm channel. Event handlers are bound to the session
 * that created them, so late or duplicate notifications from a connection we
 * already abandoned cannot affect a newer one.
 */
type ReturnListener = (messageId: string) => void;

class Session {
  connection: ChannelModel | undefined;
  channel: ConfirmChannel | undefined;
  /** Set once, by whichever failure is noticed first; the session is then unusable. */
  dead: OutboxErrorCode | undefined;
  established = false;
  blocked = false;
  channelClosed = false;
  /** `channel.publish()` returned `false`; no more writes until `drain`. */
  draining = false;
  disposal: Promise<void> | undefined;

  readonly #listeners = new Set<SessionListener>();
  readonly #drainWaiters = new Set<() => void>();
  readonly #returnListeners = new Set<ReturnListener>();
  /** messageIds returned by the broker for the in-flight mandatory publish. */
  readonly returnedMessageIds = new Set<string>();

  /** Registers a callback for failures that interrupt an in-flight publish. */
  listen(listener: SessionListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  notify(code: OutboxErrorCode): void {
    for (const listener of this.#listeners) {
      listener(code);
    }
  }

  onReturn(listener: ReturnListener): () => void {
    this.#returnListeners.add(listener);
    return () => {
      this.#returnListeners.delete(listener);
    };
  }

  noteReturn(messageId: string): void {
    this.returnedMessageIds.add(messageId);
    for (const listener of this.#returnListeners) {
      listener(messageId);
    }
  }

  onDrained(waiter: () => void): () => void {
    this.#drainWaiters.add(waiter);
    return () => {
      this.#drainWaiters.delete(waiter);
    };
  }

  markDrained(): void {
    this.draining = false;
    for (const waiter of this.#drainWaiters) {
      waiter();
    }
  }
}

/**
 * RabbitMQ implementation of `OutboxTransport` (publishes to the durable topic
 * exchange `libris.events`).
 *
 * Construction is side-effect free: nothing connects until `connect()` is
 * called. There is no timer, polling or reconnect logic here besides
 * per-operation timeouts: the publisher orchestrator decides when to call
 * `connect()` again, using the existing reconnect settings.
 *
 * Delivery semantics (important):
 * - A publish resolves only on a broker publisher confirm, so success means
 *   the broker accepted the message, not that a consumer processed it.
 * - A confirm timeout is inconclusive (the broker may have accepted the
 *   message), so a retry can duplicate it. Publishing is at-least-once and
 *   consumers must be idempotent (dedupe on `messageId`).
 * - Messages are published with `mandatory: true`. An unroutable message is
 *   returned by the broker; the publish fails with `ROUTING_NO_ROUTE` and must
 *   not be marked `PUBLISHED`. Intentionally unbound keys (e.g.
 *   `CoverIssueReported.v1`) stay `PENDING` and are retried slowly so they do
 *   not starve other events.
 *
 * Failure details are never exposed: errors are reduced to an allowlisted
 * `OutboxErrorCode`, and the connection URL, credentials, AMQP error text and
 * payloads are never logged.
 */
@Injectable()
export class RabbitMqOutboxTransport implements OutboxTransport {
  private readonly logger = new Logger(RabbitMqOutboxTransport.name);

  #session: Session | undefined;
  #connectingSession: Session | undefined;
  #connecting: Promise<void> | undefined;
  /** Why there is no usable session; reported to publishers until the next `connect()`. */
  #lastFailure: OutboxErrorCode = 'BROKER_CONNECTION_LOST';
  /** Publishes are chained so only one is ever in flight. */
  #publishQueue: Promise<void> = Promise.resolve();
  readonly #disposals = new Set<Promise<void>>();

  constructor(
    @Inject(OutboxPublisherSettings)
    private readonly settings: OutboxPublisherSettings,
  ) {}

  isConnected(): boolean {
    const session = this.#session;
    return (
      session !== undefined &&
      session.dead === undefined &&
      session.channel !== undefined
    );
  }

  connect(): Promise<void> {
    if (this.isConnected()) {
      return Promise.resolve();
    }
    this.#connecting ??= this.#establish().finally(() => {
      this.#connecting = undefined;
      this.#connectingSession = undefined;
    });
    return this.#connecting;
  }

  publish(event: OutboxTransportEvent): Promise<void> {
    const run = this.#publishQueue.then(() => this.#publishOne(event));
    this.#publishQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async close(): Promise<void> {
    for (const session of [this.#session, this.#connectingSession]) {
      if (session) {
        this.#kill(session, 'BROKER_CONNECTION_LOST');
      }
    }
    await Promise.all(this.#disposals);
  }

  // --- connecting ---------------------------------------------------------

  async #establish(): Promise<void> {
    const session = new Session();
    this.#connectingSession = session;

    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new OutboxPublishError('BROKER_CONNECTION_LOST')),
        this.settings.connectTimeoutMs,
      );
    });

    // Settles as soon as the session is killed, e.g. by close() while the
    // socket is still opening.
    let stopListening: (() => void) | undefined;
    const aborted = new Promise<never>((_resolve, reject) => {
      stopListening = session.listen((code) => {
        reject(new OutboxPublishError(code));
      });
    });

    try {
      await Promise.race([this.#open(session), timeout, aborted]);
    } catch {
      // Whatever went wrong, from the caller's view the connection could not
      // be made. The cause is dropped: it can carry the URL or credentials.
      this.#kill(session, 'BROKER_CONNECTION_LOST');
      throw new OutboxPublishError('BROKER_CONNECTION_LOST');
    } finally {
      clearTimeout(timer);
      stopListening?.();
    }
  }

  async #open(session: Session): Promise<void> {
    const url = this.settings.rabbitmqUrl;
    if (!url) {
      throw new OutboxPublishError('BROKER_CONNECTION_LOST');
    }

    const connection = await connect(
      withHeartbeat(url, this.settings.heartbeatSec),
      {
        timeout: this.settings.connectTimeoutMs,
        clientProperties: {
          connection_name: `${this.settings.instanceId}:outbox`,
        },
      },
    );
    session.connection = connection;
    // Attach before anything else: an unhandled 'error' event would throw.
    this.#watchConnection(session, connection);
    if (session.dead) {
      // Abandoned (timeout or close()) while the socket was still opening.
      await closeQuietly(connection);
      throw new OutboxPublishError('BROKER_CONNECTION_LOST');
    }

    const channel = await connection.createConfirmChannel();
    session.channel = channel;
    this.#watchChannel(session, channel);

    await channel.assertExchange(this.settings.exchange, EXCHANGE_TYPE, {
      durable: true,
      autoDelete: false,
    });

    if (session.dead) {
      throw new OutboxPublishError('BROKER_CONNECTION_LOST');
    }
    session.established = true;
    this.#lastFailure = 'BROKER_CONNECTION_LOST';
    this.#session = session;
  }

  #watchConnection(session: Session, connection: ChannelModel): void {
    connection.on('error', () => {
      this.#lose(session, 'BROKER_CONNECTION_LOST');
    });
    connection.on('close', () => {
      this.#lose(session, 'BROKER_CONNECTION_LOST');
    });
    connection.on('blocked', () => {
      if (session.dead || session.blocked) {
        return;
      }
      session.blocked = true;
      this.logger.warn('RabbitMQ blocked publishers (BROKER_BLOCKED)');
      // The in-flight message may or may not have been accepted; failing it
      // is safe under at-least-once publishing.
      session.notify('BROKER_BLOCKED');
    });
    connection.on('unblocked', () => {
      if (session.dead || !session.blocked) {
        return;
      }
      session.blocked = false;
      this.logger.log('RabbitMQ unblocked publishers');
    });
  }

  #watchChannel(session: Session, channel: ConfirmChannel): void {
    const onChannelGone = () => {
      if (session.channelClosed) {
        return;
      }
      session.channelClosed = true;
      // When the whole connection drops, amqplib closes channels first and
      // reports the connection a moment later in the same tick. Deferring one
      // microtask lets the more accurate connection failure win.
      queueMicrotask(() => {
        this.#lose(session, 'BROKER_CHANNEL_CLOSED');
      });
    };
    channel.on('error', onChannelGone);
    channel.on('close', onChannelGone);
    channel.on('return', (msg) => {
      const messageId = msg.properties.messageId;
      if (typeof messageId === 'string' && messageId.length > 0) {
        session.noteReturn(messageId);
      }
    });
  }

  /** A failure reported by the broker or the socket (as opposed to our own close). */
  #lose(session: Session, code: OutboxErrorCode): void {
    if (session.dead) {
      return;
    }
    if (session.established) {
      this.logger.warn(`RabbitMQ session lost (${code})`);
    }
    this.#kill(session, code);
  }

  /**
   * Marks the session unusable (once), fails any in-flight publish, and closes
   * its resources in the background. Safe to call repeatedly.
   */
  #kill(session: Session, code: OutboxErrorCode): void {
    if (session.dead) {
      return;
    }
    session.dead = code;
    if (this.#session === session) {
      this.#session = undefined;
      this.#lastFailure = code;
    }

    const disposal = this.#dispose(session);
    session.disposal = disposal;
    this.#disposals.add(disposal);
    void disposal.finally(() => {
      this.#disposals.delete(disposal);
    });

    session.notify(code);
  }

  /** Closes channel then connection; never rejects and never waits longer than the shutdown timeout. */
  async #dispose(session: Session): Promise<void> {
    const closeAll = async () => {
      await closeQuietly(session.channel);
      await closeQuietly(session.connection);
    };

    let timer: NodeJS.Timeout | undefined;
    const bound = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.settings.shutdownTimeoutMs);
    });
    try {
      await Promise.race([closeAll(), bound]);
    } catch {
      // `close()` may throw synchronously on an already-closed object.
    } finally {
      clearTimeout(timer);
    }
  }

  // --- publishing ---------------------------------------------------------

  async #publishOne(event: OutboxTransportEvent): Promise<void> {
    const prepared = prepare(event);
    const session = this.#session;
    const channel = session?.channel;
    if (!session || session.dead || !channel) {
      throw new OutboxPublishError(session?.dead ?? this.#lastFailure);
    }
    if (session.blocked) {
      throw new OutboxPublishError('BROKER_BLOCKED');
    }

    const { exchange, publishTimeoutMs } = this.settings;

    const messageId = prepared.options.messageId;
    if (typeof messageId !== 'string' || messageId.length === 0) {
      throw new OutboxPublishError('PUBLISH_FAILED');
    }
    const publishSession = session;
    const publishMessageId: string = messageId;
    publishSession.returnedMessageIds.delete(publishMessageId);

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let timer: NodeJS.Timeout | undefined;
      const stopListening = publishSession.listen((code) => {
        finish(new OutboxPublishError(code));
      });
      const stopReturnListening = publishSession.onReturn((returnedId) => {
        if (returnedId === publishMessageId && settled) {
          // Confirm already resolved successfully before the return arrived —
          // should not happen with RabbitMQ ordering, but never mark success
          // after an unroutable return.
          return;
        }
      });
      let stopWaitingForDrain: (() => void) | undefined;

      function finish(error?: OutboxPublishError): void {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        stopListening();
        stopReturnListening();
        stopWaitingForDrain?.();
        publishSession.returnedMessageIds.delete(publishMessageId);
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      }

      const settleConfirm = (err: Error | null): void => {
        // RabbitMQ emits `basic.return` before the publisher confirm for
        // unroutable mandatory messages. Defer one microtask so the return
        // handler can mark the messageId first.
        queueMicrotask(() => {
          if (publishSession.returnedMessageIds.has(publishMessageId)) {
            finish(new OutboxPublishError('ROUTING_NO_ROUTE'));
            return;
          }
          if (!err) {
            finish();
            return;
          }
          finish(
            new OutboxPublishError(
              session.dead ??
                (session.channelClosed
                  ? 'BROKER_CHANNEL_CLOSED'
                  : 'PUBLISH_NACK'),
            ),
          );
        });
      };

      const send = (): void => {
        if (settled) {
          return;
        }
        try {
          const accepted = channel.publish(
            exchange,
            prepared.routingKey,
            prepared.body,
            prepared.options,
            settleConfirm,
          );
          if (!accepted && !session.draining) {
            // Write-buffer backpressure, not a failure: the message was
            // buffered and its confirm is still awaited. Further writes must
            // wait for 'drain'.
            session.draining = true;
            channel.once('drain', () => {
              session.markDrained();
            });
          }
        } catch (error) {
          finish(
            new OutboxPublishError(session.dead ?? classifyOutboxError(error)),
          );
        }
      };

      timer = setTimeout(() => {
        finish(new OutboxPublishError('PUBLISH_TIMEOUT'));
      }, publishTimeoutMs);

      if (session.draining) {
        stopWaitingForDrain = session.onDrained(() => {
          stopWaitingForDrain?.();
          send();
        });
      } else {
        send();
      }
    });
  }
}

/** Closing something that is already closed is not an error worth surfacing. */
async function closeQuietly(closable?: {
  close(): Promise<void>;
}): Promise<void> {
  try {
    await closable?.close();
  } catch {
    // Ignored on purpose: the object is already closed or unusable.
  }
}

/** Adds the configured heartbeat to the URL; the URL itself is never logged. */
function withHeartbeat(url: string, heartbeatSec: number): string {
  const parsed = new URL(url);
  parsed.searchParams.set('heartbeat', String(heartbeatSec));
  return parsed.toString();
}

interface PreparedMessage {
  readonly routingKey: string;
  readonly body: Buffer;
  readonly options: Options.Publish;
}

/** Builds the AMQP message. Throws `PUBLISH_FAILED` for an event that cannot be encoded. */
function prepare(event: OutboxTransportEvent): PreparedMessage {
  const routingKey = event.eventType;
  // `createdAt` is not a database default: OutboxWriterService stores the very
  // `occurredAt` it puts in the payload as `created_at` (its spec asserts they
  // are equal), so this is the event's occurrence time.
  const timestamp = Math.floor(event.createdAt.getTime() / 1000);
  let json: string | undefined;
  try {
    json = JSON.stringify(event.payload);
  } catch {
    json = undefined;
  }
  if (
    json === undefined ||
    typeof routingKey !== 'string' ||
    routingKey.length === 0 ||
    Buffer.byteLength(routingKey) > MAX_ROUTING_KEY_BYTES ||
    !Number.isFinite(timestamp)
  ) {
    throw new OutboxPublishError('PUBLISH_FAILED');
  }

  return {
    routingKey,
    body: Buffer.from(json, 'utf8'),
    options: {
      persistent: true,
      mandatory: true,
      contentType: 'application/json',
      contentEncoding: 'utf-8',
      messageId: event.id,
      type: event.eventType,
      appId: OUTBOX_MESSAGE_APP_ID,
      timestamp,
      headers: {
        'x-event-version': event.eventVersion,
        'x-aggregate-type': event.aggregateType,
        'x-aggregate-id': event.aggregateId,
      },
    },
  };
}
