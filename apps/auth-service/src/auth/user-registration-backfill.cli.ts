/**
 * Manual entry point for {@link UserRegistrationBackfillService}.
 *
 * Not wired to npm start or any production bootstrap. Run only after
 * project-owner approval, with the applied outbox migration and valid env:
 *
 *   pnpm --filter auth-service exec tsx src/auth/user-registration-backfill.cli.ts --dry-run
 *   pnpm --filter auth-service exec tsx src/auth/user-registration-backfill.cli.ts --confirm
 *
 * Bootstraps {@link UserRegistrationBackfillCliModule} only: Prisma, the
 * transaction-scoped outbox writer, and the backfill service. It does not
 * import AppModule or start the outbox publisher / RabbitMQ.
 *
 * Do not execute during service startup. Re-runs after interruption are safe
 * because downstream consumers are idempotent on eventId / user provisioning.
 */
import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import {
  BackfillCliArgsError,
  explainMissingConfirm,
  formatBackfillUsage,
  parseBackfillCliArgs,
} from './backfill-cli-args.js';
import { UserRegistrationBackfillCliModule } from './user-registration-backfill.cli.module.js';
import {
  DEFAULT_REGISTRATION_BACKFILL_BATCH_SIZE,
  UserRegistrationBackfillService,
} from './user-registration-backfill.service.js';

const SCRIPT_NAME =
  'pnpm --filter auth-service exec tsx src/auth/user-registration-backfill.cli.ts';

export async function runUserRegistrationBackfillCli(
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
      batchSize: DEFAULT_REGISTRATION_BACKFILL_BATCH_SIZE,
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

  const app = await createContext(UserRegistrationBackfillCliModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const backfill = app.get(UserRegistrationBackfillService);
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
  /user-registration-backfill\.cli\.[cm]?[jt]s$/.test(
    process.argv[1].replaceAll('\\', '/'),
  );

if (isDirectRun) {
  await runUserRegistrationBackfillCli(process.argv.slice(2));
}
