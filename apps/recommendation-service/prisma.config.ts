import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

import { envFilePaths } from './src/config/env-file-paths.js';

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
    url: process.env.RECOMMENDATION_DATABASE_URL ?? '',
  },
});