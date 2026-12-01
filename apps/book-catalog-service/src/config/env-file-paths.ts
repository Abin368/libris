import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Env file locations are derived from this file's location, not from
 * `process.cwd()`, so they resolve the same whether the service is started
 * from the repository root, from the service directory, via `nest start`
 * (runs `dist/`), or under Vitest (runs `src/`).
 *
 * This file sits two levels below the service root in both layouts
 * (`src/config/` and `dist/config/`).
 */
const serviceRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const repoRoot = resolve(serviceRoot, '..', '..');

/**
 * Order matters: @nestjs/config takes a variable from the first file that
 * defines it, so the service file must come before the shared root file.
 * Real process environment variables still override both. Missing files are
 * skipped.
 */
export const envFilePaths = [join(serviceRoot, '.env'), join(repoRoot, '.env')];
