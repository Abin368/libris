import 'reflect-metadata';

import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { connect } from 'amqplib';
import type { DynamicModule, Type } from '@nestjs/common';

import { AppModule } from '../app.module.js';
import { OutboxPublisherModule } from '../outbox/outbox-publisher.module.js';
import { OutboxTransportModule } from '../outbox/outbox-transport.module.js';
import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { OutboxWriterService } from '../outbox/outbox-writer.service.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthModule } from './auth.module.js';
import { UserRegistrationBackfillCliModule } from './user-registration-backfill.cli.module.js';
import { UserRegistrationBackfillService } from './user-registration-backfill.service.js';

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

describe('UserRegistrationBackfillCliModule', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('imports only configuration, Prisma, and the outbox writer', async () => {
    const imported = await collectImportedModuleTypes(
      UserRegistrationBackfillCliModule,
    );

    expect(imported.has(ConfigModule)).toBe(true);
    expect(imported.has(PrismaModule)).toBe(true);
    expect(imported.has(OutboxWriterModule)).toBe(true);
    expect(imported.has(AppModule)).toBe(false);
    expect(imported.has(AuthModule)).toBe(false);
    expect(imported.has(OutboxPublisherModule)).toBe(false);
    expect(imported.has(OutboxTransportModule)).toBe(false);
  });

  it('resolves the backfill service and Prisma without connecting to RabbitMQ', async () => {
    const prisma = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      user: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              AUTH_DATABASE_URL:
                'postgresql://user:pass@127.0.0.1:5435/auth_db',
            }),
          ],
        }),
        PrismaModule,
        OutboxWriterModule,
      ],
      providers: [UserRegistrationBackfillService],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    await moduleRef.init();

    expect(moduleRef.get(UserRegistrationBackfillService)).toBeInstanceOf(
      UserRegistrationBackfillService,
    );
    expect(moduleRef.get(PrismaService)).toBe(prisma);
    expect(moduleRef.get(OutboxWriterService)).toBeInstanceOf(
      OutboxWriterService,
    );
    expect(connect).not.toHaveBeenCalled();

    await moduleRef.close();
  });

  it('dry-run through the dedicated providers performs no writes or enqueue', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const prisma = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      user: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([{ id: 'user-1', createdAt }])
          .mockResolvedValueOnce([]),
      },
      $transaction: vi.fn(),
    };
    const enqueue = vi.fn();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              AUTH_DATABASE_URL:
                'postgresql://user:pass@127.0.0.1:5435/auth_db',
            }),
          ],
        }),
        PrismaModule,
        OutboxWriterModule,
      ],
      providers: [UserRegistrationBackfillService],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(OutboxWriterService)
      .useValue({ enqueue })
      .compile();

    const summary = await moduleRef
      .get(UserRegistrationBackfillService)
      .runBackfill({ dryRun: true });

    expect(summary).toMatchObject({
      processed: 1,
      enqueued: 1,
      dryRun: true,
      errors: 0,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();

    await moduleRef.close();
  });
});
