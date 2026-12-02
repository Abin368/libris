import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

import { envFilePaths } from './src/config/env-file-paths.js';

// Prisma 7 no longer loads .env files itself. Load the same files, in the same
// order, as the NestJS runtime (service .env, then the repository root .env) so
// the CLI and the app always use the same READING_DATABASE_URL. Paths are
// derived from this file's location, so the working directory does not matter.
// `process.loadEnvFile` never overrides variables that are already set, which
// keeps real environment variables (CI, production) authoritative.
for (const path of envFilePaths) {
  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // `prisma generate` (also run on `pnpm install`) needs no database, so a
    // missing URL must not break it, as it would with `env('READING_DATABASE_URL')`.
    // Commands that connect (migrate, ...) fail with Prisma's own error when
    // the URL is empty. The value is never printed.
    url: process.env.READING_DATABASE_URL ?? '',
  },
});
