/**
 * Manual entry point for {@link LibrisIdBackfillService}.
 *
 * Not wired to npm start or any production bootstrap. Run only after
 * project-owner approval and with migrations applied:
 *
 *   pnpm --filter user-service exec tsx src/profiles/libris-id-backfill.cli.ts
 */
import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module.js';
import { LibrisIdBackfillService } from './libris-id-backfill.service.js';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const backfill = app.get(LibrisIdBackfillService);
    const summary = await backfill.runBackfill();
    // eslint-disable-next-line no-console -- CLI entry
    console.log(JSON.stringify(summary));
  } finally {
    await app.close();
  }
}

await main();