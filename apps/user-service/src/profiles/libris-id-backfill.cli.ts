/**
 * Manual entry point for {@link LibrisIdBackfillService}.
 *
 * Not wired to npm start or any production bootstrap. Run only after
 * project-owner approval and with migrations applied:
 *
 *   pnpm --filter user-service exec tsx src/profiles/libris-id-backfill.cli.ts --dry-run
 *   pnpm --filter user-service exec tsx src/profiles/libris-id-backfill.cli.ts --confirm
 *
 * Bootstraps {@link LibrisIdBackfillCliModule} only: Prisma, ProfilesService,
 * the Libris ID allocator, and the backfill service. It does not import
 * AppModule or start the registration consumer, outbox publisher, or RabbitMQ.
 *
 * Do not execute during service startup. Re-runs after interruption are safe.
 */
import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import {
  BackfillCliArgsError,
  explainMissingConfirm,
  formatBackfillUsage,
  parseBackfillCliArgs,
} from './backfill-cli-args.js';
import { LibrisIdBackfillCliModule } from './libris-id-backfill.cli.module.js';
import {
  DEFAULT_LIBRIS_ID_BACKFILL_BATCH_SIZE,
  LibrisIdBackfillService,
} from './libris-id-backfill.service.js';

const SCRIPT_NAME =
  'pnpm --filter user-service exec tsx src/profiles/libris-id-backfill.cli.ts';

export async function runLibrisIdBackfillCli(
  argv: readonly string[],
  deps: {
    readonly createContext?: typeof NestFactory.createApplicationContext;
    readonly exit?: (code: number) => void;
    readonly writeOut?: (message: string) => void;
    readonly writeErr?: (message: string) => void;
  } = {},
): Promise<number> {
  const writeOut = deps.writeOut ?? ((message) => console.log(message));
  const writeErr = deps.writeErr ?? ((message) => console.error(message));
  const exit = deps.exit ?? ((code) => process.exit(code));
  const createContext =
    deps.createContext ??
    ((module, options) =>
      NestFactory.createApplicationContext(module, options));

  let options;
  try {
    options = parseBackfillCliArgs(argv, {
      batchSize: DEFAULT_LIBRIS_ID_BACKFILL_BATCH_SIZE,
    });
  } catch (error) {
    const message =
      error instanceof BackfillCliArgsError
        ? error.message
        : 'Invalid CLI arguments';
    writeErr(message);
    writeErr(formatBackfillUsage(SCRIPT_NAME));
    exit(1);
    return 1;
  }

  if (options.help) {
    writeOut(formatBackfillUsage(SCRIPT_NAME));
    exit(0);
    return 0;
  }

  if (!options.dryRun && !options.confirm) {
    writeErr(explainMissingConfirm(SCRIPT_NAME));
    exit(1);
    return 1;
  }

  const app = await createContext(LibrisIdBackfillCliModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const backfill = app.get(LibrisIdBackfillService);
    const summary = await backfill.runBackfill({
      batchSize: options.batchSize,
      dryRun: options.dryRun,
    });
    writeOut(JSON.stringify(summary));
    if (summary.errors > 0) {
      writeErr(
        `Backfill completed with errors=${summary.errors} failedUserIds=${summary.failedUserIds.join(',')}`,
      );
      exit(2);
      return 2;
    }
    exit(0);
    return 0;
  } finally {
    await app.close();
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  /libris-id-backfill\.cli\.[cm]?[jt]s$/.test(
    process.argv[1].replaceAll('\\', '/'),
  );

if (isDirectRun) {
  await runLibrisIdBackfillCli(process.argv.slice(2));
}
