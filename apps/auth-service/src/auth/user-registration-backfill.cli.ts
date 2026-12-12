/**
 * Manual entry point for {@link UserRegistrationBackfillService}.
 *
 * Not wired to npm start or any production bootstrap. Run only after
 * project-owner approval, with a applied outbox migration and valid env:
 *
 *   pnpm --filter auth-service exec tsx src/auth/user-registration-backfill.cli.ts
 *
 * (Or build first and run the compiled script from `dist/` with the same env
 * the service uses.)
 */
import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module.js';
import { UserRegistrationBackfillService } from './user-registration-backfill.service.js';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const backfill = app.get(UserRegistrationBackfillService);
    const summary = await backfill.runBackfill();
    // eslint-disable-next-line no-console -- CLI entry
    console.log(JSON.stringify(summary));
  } finally {
    await app.close();
  }
}

await main();