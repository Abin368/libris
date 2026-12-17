import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { connect } from 'amqplib';

import { PrismaService } from '../prisma/prisma.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { ProfileProvisioningService } from './profile-provisioning.service.js';
import { RegistrationConsumerModule } from './registration-consumer.module.js';
import { RegistrationConsumerService } from './registration-consumer.service.js';

vi.mock('amqplib', () => ({ connect: vi.fn() }));

const config = (enabled: boolean) => ({
  PROFILE_PROVISIONING_CONSUMER_ENABLED: enabled,
  RABBITMQ_URL: 'amqp://user:pw@localhost:5672',
  RABBITMQ_EXCHANGE: 'libris.events',
  PROFILE_PROVISIONING_QUEUE: 'user-service.profile-provisioning',
  PROFILE_PROVISIONING_DLQ: 'user-service.profile-provisioning.dlq',
  PROFILE_PROVISIONING_PREFETCH: 10,
  PROFILE_PROVISIONING_MAX_RETRIES: 5,
  PROFILE_PROVISIONING_RECONNECT_BASE_DELAY_MS: 1000,
  PROFILE_PROVISIONING_RECONNECT_MAX_DELAY_MS: 30_000,
  PROFILE_PROVISIONING_SHUTDOWN_TIMEOUT_MS: 10_000,
  RABBITMQ_HEARTBEAT_SEC: 30,
  USER_DATABASE_URL: 'postgresql://user:pass@localhost:5435/user_db',
});

const buildModule = async (enabled: boolean) => {
  const prisma = {
    $transaction: vi.fn(),
    processedRegistrationEvent: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    userProfile: {
      findUnique: vi.fn(),
    },
  };
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [() => config(enabled)],
      }),
      RegistrationConsumerModule,
    ],
  })
    .overrideProvider(PrismaService)
    .useValue(prisma)
    .compile();
  return { moduleRef, prisma };
};

describe('RegistrationConsumerModule', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('wires ProfileProvisioningService with PrismaService and ProfilesService', async () => {
    const { moduleRef, prisma } = await buildModule(false);

    const provisioning = moduleRef.get(ProfileProvisioningService);
    const profiles = moduleRef.get(ProfilesService, { strict: false });
    const resolvedPrisma = moduleRef.get(PrismaService, { strict: false });

    expect(provisioning).toBeInstanceOf(ProfileProvisioningService);
    expect(profiles).toBeInstanceOf(ProfilesService);
    expect(resolvedPrisma).toBe(prisma);
    expect(
      (provisioning as unknown as { prisma: unknown }).prisma,
    ).toBe(prisma);
    expect(
      (provisioning as unknown as { profiles: unknown }).profiles,
    ).toBe(profiles);

    await moduleRef.close();
  });

  it('initialises with its required consumer dependencies', async () => {
    const { moduleRef } = await buildModule(false);

    expect(moduleRef.get(RegistrationConsumerService)).toBeInstanceOf(
      RegistrationConsumerService,
    );
    await moduleRef.init();
    await moduleRef.close();
  });

  it('does nothing at all at init when the consumer is disabled', async () => {
    const { moduleRef } = await buildModule(false);

    await moduleRef.init();

    expect(connect).not.toHaveBeenCalled();
    await moduleRef.close();
  });
});
