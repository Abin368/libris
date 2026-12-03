import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serviceRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const repoRoot = resolve(serviceRoot, '..', '..');

export const envFilePaths = [join(serviceRoot, '.env'), join(repoRoot, '.env')];