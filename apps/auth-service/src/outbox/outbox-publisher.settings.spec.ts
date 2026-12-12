import { generateKeyPairSync } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { envValidationSchema } from '../config/env.validation.js';
import {
  getProcessInstanceId,
  OutboxPublisherSettings,
} from './outbox-publisher.settings.js';

const RABBITMQ_URL = 'amqp://rabbituser:supersecretpw@localhost:5672';
const TEST_OTP_PEPPER = 'unit-test-otp-pepper-32chars-min!!';

const { privateKey: p256PrivateKeyPem } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

/** Runs the real validation schema, so the settings see exactly what the app would. */
const settingsFrom = (raw: Record<string, unknown> = {}) => {
  const { error, value } = envValidationSchema.validate(
    {
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: 5435,
      AUTH_DATABASE_URL: 'postgresql://user:pw@localhost:5435/auth_db',
      JWT_ACCESS_PRIVATE_KEY: p256PrivateKeyPem,
      OTP_HASH_PEPPER: TEST_OTP_PEPPER,
      RABBITMQ_URL,
      ...raw,
    },
    { abortEarly: false, allowUnknown: true },
  );
  expect(error).toBeUndefined();

  const config = {
    get: (key: string) => (value as Record<string, unknown>)[key],
  } as unknown as ConfigService<never, true>;
  return new OutboxPublisherSettings(config as never);
};

describe('OutboxPublisherSettings', () => {
  it('exposes the validated defaults', () => {
    const settings = settingsFrom();

    // Opt-in: a RabbitMQ URL alone does not turn the publisher on.
    expect(settings.enabled).toBe(false);
    expect(settings.rabbitmqUrl).toBe(RABBITMQ_URL);
    expect(settings.exchange).toBe('libris.events');
    expect(settings.pollIntervalMs).toBe(1000);
    expect(settings.batchSize).toBe(50);
    expect(settings.leaseMs).toBe(30_000);
    expect(settings.maxRetries).toBe(10);
    expect(settings.retryBaseDelayMs).toBe(1000);
    expect(settings.retryMaxDelayMs).toBe(60_000);
    expect(settings.connectTimeoutMs).toBe(5000);
    expect(settings.publishTimeoutMs).toBe(5000);
    expect(settings.reconnectBaseDelayMs).toBe(1000);
    expect(settings.reconnectMaxDelayMs).toBe(30_000);
    expect(settings.shutdownTimeoutMs).toBe(10_000);
    expect(settings.heartbeatSec).toBe(30);
  });

  it('exposes configured values as numbers and booleans', () => {
    const settings = settingsFrom({
      OUTBOX_PUBLISHER_ENABLED: 'true',
      RABBITMQ_EXCHANGE: 'custom.events',
      OUTBOX_POLL_INTERVAL_MS: '250',
      OUTBOX_BATCH_SIZE: '10',
      OUTBOX_LEASE_MS: '20000',
      OUTBOX_MAX_RETRIES: '3',
      OUTBOX_RETRY_BASE_DELAY_MS: '500',
      OUTBOX_RETRY_MAX_DELAY_MS: '8000',
      OUTBOX_CONNECT_TIMEOUT_MS: '2000',
      OUTBOX_PUBLISH_TIMEOUT_MS: '1500',
      OUTBOX_RECONNECT_BASE_DELAY_MS: '200',
      OUTBOX_RECONNECT_MAX_DELAY_MS: '4000',
      OUTBOX_SHUTDOWN_TIMEOUT_MS: '3000',
      RABBITMQ_HEARTBEAT_SEC: '15',
    });

    expect(settings).toMatchObject({
      enabled: true,
      exchange: 'custom.events',
      pollIntervalMs: 250,
      batchSize: 10,
      leaseMs: 20_000,
      maxRetries: 3,
      retryBaseDelayMs: 500,
      retryMaxDelayMs: 8000,
      connectTimeoutMs: 2000,
      publishTimeoutMs: 1500,
      reconnectBaseDelayMs: 200,
      reconnectMaxDelayMs: 4000,
      shutdownTimeoutMs: 3000,
      heartbeatSec: 15,
    });
  });

  it('is disabled without any RabbitMQ URL', () => {
    for (const url of [undefined, '']) {
      const settings = settingsFrom({
        OUTBOX_PUBLISHER_ENABLED: 'false',
        RABBITMQ_URL: url,
      });

      expect(settings.enabled).toBe(false);
      expect(settings.rabbitmqUrl).toBeUndefined();
    }
  });

  it('can be resolved from the Nest container', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        OutboxPublisherSettings,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              ({
                OUTBOX_PUBLISHER_ENABLED: false,
                RABBITMQ_EXCHANGE: 'libris.events',
                OUTBOX_POLL_INTERVAL_MS: 1000,
                OUTBOX_BATCH_SIZE: 50,
                OUTBOX_LEASE_MS: 30_000,
                OUTBOX_MAX_RETRIES: 10,
                OUTBOX_RETRY_BASE_DELAY_MS: 1000,
                OUTBOX_RETRY_MAX_DELAY_MS: 60_000,
                OUTBOX_CONNECT_TIMEOUT_MS: 5000,
                OUTBOX_PUBLISH_TIMEOUT_MS: 5000,
                OUTBOX_RECONNECT_BASE_DELAY_MS: 1000,
                OUTBOX_RECONNECT_MAX_DELAY_MS: 30_000,
                OUTBOX_SHUTDOWN_TIMEOUT_MS: 10_000,
                RABBITMQ_HEARTBEAT_SEC: 30,
              })[key],
          },
        },
      ],
    }).compile();

    const settings = moduleRef.get(OutboxPublisherSettings);

    expect(settings.enabled).toBe(false);
    expect(settings.exchange).toBe('libris.events');
    // The first Nest compile in a cold test run can be slow to load modules.
  }, 30_000);

  describe('instance ID', () => {
    it('is stable across settings objects within one process', () => {
      const first = settingsFrom();
      const second = settingsFrom({ OUTBOX_BATCH_SIZE: 5 });

      expect(first.instanceId).toBe(second.instanceId);
      expect(first.instanceId).toBe(getProcessInstanceId());
      expect(getProcessInstanceId()).toBe(getProcessInstanceId());
    });

    it('identifies the service and process and fits the lease owner column sensibly', () => {
      const { instanceId } = settingsFrom();

      expect(instanceId).toMatch(
        /^auth-service:[A-Za-z0-9.-]*:\d+:[0-9a-f]{12}$/,
      );
      expect(instanceId).toContain(`:${process.pid}:`);
      expect(instanceId.length).toBeLessThanOrEqual(128);
    });

    it('differs between processes, because of its random component', async () => {
      vi.resetModules();
      const fresh = await import('./outbox-publisher.settings.js');

      expect(fresh.getProcessInstanceId()).not.toBe(getProcessInstanceId());
      // The same process id and host, so only the random part can differ.
      expect(fresh.getProcessInstanceId().split(':').slice(0, 3)).toEqual(
        getProcessInstanceId().split(':').slice(0, 3),
      );
    });
  });

  describe('secret safety', () => {
    it('does not expose the RabbitMQ URL when the settings are serialized or inspected', () => {
      const settings = settingsFrom();

      expect(Object.keys(settings)).not.toContain('rabbitmqUrl');
      expect(JSON.stringify(settings)).not.toMatch(
        /supersecretpw|rabbituser|amqp:/,
      );
      expect(Object.values(settings).join(' ')).not.toContain('supersecretpw');
    });

    it('does not put the RabbitMQ URL into the instance ID', () => {
      expect(settingsFrom().instanceId).not.toMatch(
        /supersecretpw|rabbituser|amqp/,
      );
    });
  });
});
