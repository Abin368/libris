import 'reflect-metadata';

import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { connect } from 'amqplib';
import type { DynamicModule, Type } from '@nestjs/common';

import { AppModule } from '../app.module.js';
import { BlocksModule } from '../blocks/blocks.module.js';
import { RegistrationConsumerModule } from '../messaging/registration-consumer.module.js';
import { OutboxPublisherModule } from '../outbox/outbox-publisher.module.js';
import { OutboxTransportModule } from '../outbox/outbox-transport.module.js';
import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LibrisIdBackfillCliModule } from './libris-id-backfill.cli.module.js';
import { LibrisIdBackfillService } from './libris-id-backfill.service.js';
import { LibrisIdAllocator } from './libris-id.allocator.js';
import { ProfilesModule } from './profiles.module.js';
import { ProfilesService } from './profiles.service.js';

vi.mock('amqplib', () => ({ connect: vi.fn() }));

function unwrapModule(entry: unknown): Type<unknown> | undefined {
  if (typeof entry === 'function') {
    return entry as Type<unknown>;
  }
  if (
    entry !== null &&
    typeof entry === 'object' &&
    'module' in entry &&
    typeof (entry as DynamicModule).module === 'function'
  ) {
    return (entry as DynamicModule).module;
  }
  return undefined;
}

async function collectImportedModuleTypes(
  root: Type<unknown>,
): Promise<Set<Type<unknown>>> {
  const seen = new Set<Type<unknown>>();
  const queue: Type<unknown>[] = [root];

  while (queue.length > 0) {
    const current = queue.pop()!;
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);
    const imports = (Reflect.getMetadata(MODULE_METADATA.IMPORTS, current) ??
      []) as unknown[];
    for (const imported of imports) {
      const resolved = imported instanceof Promise ? await imported : imported;
      const type = unwrapModule(resolved);
      if (type !== undefined) {
        queue.push(type);
      }
    }
  }

  return seen;
}

describe('LibrisIdBackfillCliModule', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('imports only configuration, Prisma, and the outbox writer', async () => {
    const imported = await collectImportedModuleTypes(
      LibrisIdBackfillCliModule,
    );

    expect(imported.has(ConfigModule)).toBe(true);
    expect(imported.has(PrismaModule)).toBe(true);
    expect(imported.has(OutboxWriterModule)).toBe(true);
    expect(imported.has(BlocksModule)).toBe(true);
    expect(imported.has(AppModule)).toBe(false);
    expect(imported.has(ProfilesModule)).toBe(false);
    expect(imported.has(RegistrationConsumerModule)).toBe(false);
    expect(imported.has(OutboxPublisherModule)).toBe(false);
    expect(imported.has(OutboxTransportModule)).toBe(false);
  });

  it('resolves the backfill service, ProfilesService and Prisma without RabbitMQ', async () => {
    const prisma = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      userProfile: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn(),
      },
      $transaction: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              USER_DATABASE_URL:
                'postgresql://user:pass@127.0.0.1:5435/user_db',
            }),
          ],
        }),
        PrismaModule,
        OutboxWriterModule,
        BlocksModule,
      ],
      providers: [LibrisIdAllocator, ProfilesService, LibrisIdBackfillService],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    await moduleRef.init();

    expect(moduleRef.get(LibrisIdBackfillService)).toBeInstanceOf(
      LibrisIdBackfillService,
    );
    expect(moduleRef.get(ProfilesService)).toBeInstanceOf(ProfilesService);
    expect(moduleRef.get(LibrisIdAllocator)).toBeInstanceOf(LibrisIdAllocator);
    expect(moduleRef.get(PrismaService)).toBe(prisma);
    expect(connect).not.toHaveBeenCalled();

    await moduleRef.close();
  });

  it('dry-run through the dedicated providers performs no writes', async () => {
    const prisma = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      userProfile: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([
            { id: '0192f5a0-0000-7000-8000-000000000001' },
          ])
          .mockResolvedValueOnce([]),
        findUnique: vi.fn().mockResolvedValue({ librisId: null }),
      },
      $transaction: vi.fn(),
    };
    const ensureProfile = vi.fn();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              USER_DATABASE_URL:
                'postgresql://user:pass@127.0.0.1:5435/user_db',
            }),
          ],
        }),
        PrismaModule,
        OutboxWriterModule,
      ],
      providers: [
        LibrisIdAllocator,
        { provide: ProfilesService, useValue: { ensureProfile } },
        LibrisIdBackfillService,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    const summary = await moduleRef
      .get(LibrisIdBackfillService)
      .runBackfill({ dryRun: true });

    expect(summary).toMatchObject({
      scanned: 1,
      assigned: 1,
      dryRun: true,
      errors: 0,
    });
    expect(ensureProfile).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();

    await moduleRef.close();
  });
});
